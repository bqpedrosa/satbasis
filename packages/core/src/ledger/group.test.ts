import { describe, expect, it } from "vitest";
import type {
  LedgerEvent,
  SelfTransferInEvent,
  SelfTransferOutEvent,
} from "../contract";
import {
  makeConsolidationChain,
  makeExcessPair,
  makeShortfallMovement,
} from "../fixtures";
import {
  feeReadingOutflowIds,
  groupLedgerEvents,
  movedSatsOf,
  planMovement,
  readMovement,
  resolveGroups,
  transferGroupSchema,
  ungroupLedgerEvents,
} from "./group";

const T0 = 1_700_000_000_000;

const out = (
  id: string,
  occurredAt: number,
  sats: number,
  feeSats: number | null = null,
  txid: string | null = null,
): SelfTransferOutEvent => ({
  id,
  type: "selfTransferOut",
  occurredAt,
  updatedAt: occurredAt,
  settlementCurrency: "EUR",
  sats,
  feeSats,
  description: null,
  note: null,
  sourceId: "src_exchange",
  sourceLabel: "Exchange",
  counterparty: null,
  externalId: id,
  txid,
  pairingStatus: "pending",
  pairedEventId: null,
});

const inn = (
  id: string,
  occurredAt: number,
  sats: number,
  sourceId = "src_cold",
): SelfTransferInEvent => ({
  id,
  type: "selfTransferIn",
  occurredAt,
  updatedAt: occurredAt,
  settlementCurrency: "EUR",
  sats,
  feeSats: null,
  description: null,
  note: null,
  sourceId,
  sourceLabel: "Cold storage",
  counterparty: null,
  externalId: id,
  txid: null,
  pairingStatus: "pending",
  pairedEventId: null,
});

const paired = <T extends LedgerEvent>(event: T): T =>
  ({
    ...event,
    pairingStatus: "paired",
    pairedEventId: null,
  }) as T;

const groupOf = (
  events: readonly LedgerEvent[],
  outflowIds: readonly string[],
  inflowIds: readonly string[],
  redecidedInflowIds: readonly string[] = [],
) =>
  groupLedgerEvents({
    events,
    groups: [],
    outflowIds,
    inflowIds,
    redecidedInflowIds,
    now: T0 + 3_000,
  });

describe("readMovement", () => {
  it("accepts a movement whose sums are equal", () => {
    const reading = readMovement([
      out("evt_out", T0, 100_000, 1_000),
      inn("evt_in", T0 + 1_000, 99_000),
    ]);

    expect(reading).toEqual({
      outcome: "accepted",
      outflowSats: 100_000,
      outflowNetSats: 99_000,
      inflowSats: 99_000,
      unplacedSats: 0,
    });
  });

  it("refuses a movement whose inflows exceed the outflows' net, naming the difference", () => {
    const reading = readMovement([
      out("evt_out", T0, 100_000, 1_000),
      inn("evt_in", T0 + 1_000, 100_000),
    ]);

    expect(reading.outcome).toBe("refused");

    if (reading.outcome !== "refused") {
      return;
    }

    expect(reading.excessSats).toBe(1_000);
    expect(reading.message).toContain("1000");
  });

  it("accepts a shortfall and reports its unplaced sats", () => {
    const reading = readMovement([
      out("evt_out", T0, 100_000, 1_000),
      inn("evt_in", T0 + 1_000, 98_000),
    ]);

    expect(reading.outcome).toBe("accepted");

    if (reading.outcome !== "accepted") {
      return;
    }

    expect(reading.unplacedSats).toBe(1_000);
  });

  it("reports the sats that reached a destination the log does not record", () => {
    const reading = readMovement([
      out("evt_out", T0, 500_000, 5_000),
      inn("evt_in", T0 + 1_000, 300_000),
    ]);

    expect(reading.outcome).toBe("accepted");

    if (reading.outcome !== "accepted") {
      return;
    }

    expect(reading.outflowNetSats).toBe(495_000);
    expect(reading.unplacedSats).toBe(195_000);
  });

  it("reads a null fee as zero and bounds a fee larger than its sats", () => {
    const nullFee = readMovement([
      out("evt_out", T0, 100_000, null),
      inn("evt_in", T0 + 1_000, 100_000),
    ]);

    expect(nullFee.outcome).toBe("accepted");

    const oversized = readMovement([
      out("evt_out", T0, 100_000, 150_000),
      inn("evt_in", T0 + 1_000, 0),
    ]);

    expect(oversized.outcome).toBe("accepted");

    if (oversized.outcome !== "accepted") {
      return;
    }

    expect(oversized.unplacedSats).toBe(0);
    expect(oversized.outflowNetSats).toBe(0);
  });

  it("reads one fee for a transaction with two outflow events", () => {
    const txid = "aa".repeat(32);
    const members = [
      out("evt_out_a", T0, 40_000, 1_000, txid),
      out("evt_out_b", T0, 60_000, 1_000, txid),
      inn("evt_in", T0 + 1_000, 99_000),
    ];
    const reading = readMovement(members);

    expect(reading).toEqual({
      outcome: "accepted",
      outflowSats: 100_000,
      outflowNetSats: 99_000,
      inflowSats: 99_000,
      unplacedSats: 0,
    });
  });

  it("elects the first outflow of a transaction and leaves the other its gross sats", () => {
    const txid = "aa".repeat(32);
    const first = out("evt_out_a", T0, 40_000, 1_000, txid);
    const second = out("evt_out_b", T0 + 1_000, 60_000, 1_000, txid);
    const feeReadingIds = feeReadingOutflowIds([second, first]);

    expect([...feeReadingIds]).toEqual(["evt_out_a"]);
    expect(movedSatsOf(first, feeReadingIds)).toBe(39_000);
    expect(movedSatsOf(second, feeReadingIds)).toBe(60_000);
  });

  it("reads each outflow's own fee when its transaction is null", () => {
    const first = out("evt_out_a", T0, 100_000, 1_000);
    const second = out("evt_out_b", T0 + 1_000, 100_000, 1_000);
    const reading = readMovement([
      first,
      second,
      inn("evt_in", T0 + 2_000, 198_000),
    ]);

    expect(reading.outcome).toBe("accepted");

    if (reading.outcome !== "accepted") {
      return;
    }

    expect(reading.outflowNetSats).toBe(198_000);
    expect(reading.unplacedSats).toBe(0);
  });

  it("lets no receipt read the fee of the transaction it shares", () => {
    const txid = "aa".repeat(32);
    const receipt = { ...inn("evt_in", T0, 99_000), txid };
    const outflow = out("evt_out", T0 + 1_000, 100_000, 1_000, txid);
    const reading = readMovement([receipt, outflow]);

    expect([...feeReadingOutflowIds([receipt, outflow])]).toEqual(["evt_out"]);
    expect(reading.outcome).toBe("accepted");

    if (reading.outcome !== "accepted") {
      return;
    }

    expect(reading.unplacedSats).toBe(0);
  });

  it("refuses the excess pair the fixtures build", () => {
    const { outflow, inflow } = makeExcessPair();

    expect(readMovement([outflow, inflow])).toEqual({
      outcome: "refused",
      outflowSats: 100_000,
      outflowNetSats: 99_000,
      inflowSats: 100_000,
      excessSats: 1_000,
      message: expect.stringContaining("1000 sats"),
    });
  });
});

describe("planMovement", () => {
  it("fills the inflows in total order from the outflows in total order", () => {
    const plan = planMovement([
      out("evt_out_a", T0, 100_000),
      inn("evt_in_a", T0 + 10_000, 60_000),
      inn("evt_in_b", T0 + 20_000, 40_000),
    ]);

    expect(plan.entries).toEqual([
      {
        outflowId: "evt_out_a",
        movedSats: 100_000,
        segments: [
          { inflowId: "evt_in_a", sats: 60_000 },
          { inflowId: "evt_in_b", sats: 40_000 },
        ],
        residualSats: 0,
      },
    ]);
  });

  it("places an inflow that occurs before its funding outflow without lookahead", () => {
    const plan = planMovement([
      inn("evt_in_early", T0, 50_000),
      out("evt_out_late", T0 + 10_000, 50_000),
    ]);

    expect(plan.entries[0]?.segments).toEqual([
      { inflowId: "evt_in_early", sats: 50_000 },
    ]);
    expect(plan.entries[0]?.residualSats).toBe(0);
  });

  it("crosses an inflow boundary and leaves the tail as the residual", () => {
    const plan = planMovement([
      out("evt_out_a", T0, 30_000),
      out("evt_out_b", T0 + 1_000, 90_000),
      inn("evt_in_a", T0 + 2_000, 50_000),
    ]);

    expect(plan.entries).toEqual([
      {
        outflowId: "evt_out_a",
        movedSats: 30_000,
        segments: [{ inflowId: "evt_in_a", sats: 30_000 }],
        residualSats: 0,
      },
      {
        outflowId: "evt_out_b",
        movedSats: 90_000,
        segments: [{ inflowId: "evt_in_a", sats: 20_000 }],
        residualSats: 70_000,
      },
    ]);
  });

  it("derives the same plan whatever the input order", () => {
    const { events, outflows, inflows } = makeConsolidationChain();
    const members = [...outflows, ...inflows];
    const forward = planMovement(members);
    const backward = planMovement([...members].reverse());

    expect(backward).toEqual(forward);
    expect(forward.reading.outcome).toBe("accepted");
    expect(
      forward.entries.reduce((total, entry) => total + entry.residualSats, 0),
    ).toBe(0);
    expect(events.length).toBeGreaterThan(0);
  });

  it("fills the whole flow of a balanced consolidation in the stated order", () => {
    const { outflows, inflows } = makeConsolidationChain();
    const plan = planMovement([...outflows, ...inflows]);

    expect(plan.entries[7]).toEqual({
      outflowId: "evt_consolidation_out_8",
      movedSats: 99_000,
      segments: [
        { inflowId: "evt_consolidation_in_1", sats: 49_500 },
        { inflowId: "evt_consolidation_in_2", sats: 49_500 },
      ],
      residualSats: 0,
    });
    expect(
      plan.entries.reduce(
        (total, entry) =>
          total +
          entry.segments.reduce((sum, segment) => sum + segment.sats, 0),
        0,
      ),
    ).toBe(1_485_000);
  });
});

describe("groupLedgerEvents", () => {
  it("accepts a balanced consolidation once and marks every member paired with no id", () => {
    const { events, outflows, inflows } = makeConsolidationChain();
    const result = groupOf(
      events,
      outflows.map((event) => event.id),
      inflows.map((event) => event.id),
    );

    expect(result.outcome).toBe("written");

    if (result.outcome !== "written") {
      return;
    }

    expect(result.group.outflowEventIds).toHaveLength(15);
    expect(result.group.inflowEventIds).toHaveLength(2);
    expect(result.group.redecidedInflowIds).toEqual([]);

    for (const event of result.events) {
      if (event.type !== "selfTransferOut" && event.type !== "selfTransferIn") {
        continue;
      }

      expect(event.pairingStatus).toBe("paired");
      expect(event.pairedEventId).toBeNull();
    }
  });

  it("leaves a transfer the group does not claim exactly as it was", () => {
    const { events, outflows, inflows } = makeConsolidationChain();
    const unclaimed = out("evt_unclaimed_out", T0 + 9_000, 50_000);
    const result = groupOf(
      [...events, unclaimed],
      outflows.map((event) => event.id),
      inflows.map((event) => event.id),
    );

    expect(result.outcome).toBe("written");

    if (result.outcome !== "written") {
      return;
    }

    expect(
      result.events.find((event) => event.id === unclaimed.id),
    ).toStrictEqual(unclaimed);
  });

  it("accepts a shortfall and refuses an excess without touching the log", () => {
    const shortfall = makeShortfallMovement();
    const accepted = groupOf(
      shortfall.events,
      shortfall.outflows.map((event) => event.id),
      shortfall.inflows.map((event) => event.id),
    );

    expect(accepted.outcome).toBe("written");

    const excess = makeExcessPair();
    const refused = groupOf(
      excess.events,
      [excess.outflow.id],
      [excess.inflow.id],
    );

    expect(refused).toEqual({
      outcome: "refused",
      excessSats: 1_000,
      message: expect.stringContaining("1000"),
    });
  });

  it("refuses a member another group claims, a duplicate, and one event on both sides", () => {
    const { outflows, inflows } = makeConsolidationChain();
    const claimedGroup = transferGroupSchema.parse({
      id: "grp_existing",
      createdAt: T0,
      updatedAt: T0,
      outflowEventIds: [outflows[0]?.id],
      inflowEventIds: [inflows[0]?.id],
    });

    const duplicate = groupLedgerEvents({
      events: [...outflows, ...inflows],
      groups: [],
      outflowIds: [outflows[0]?.id ?? "", outflows[0]?.id ?? ""],
      inflowIds: [inflows[0]?.id ?? ""],
      now: T0,
    });

    const bothSides = groupLedgerEvents({
      events: [...outflows, ...inflows],
      groups: [],
      outflowIds: [outflows[0]?.id ?? ""],
      inflowIds: [outflows[0]?.id ?? ""],
      now: T0,
    });

    const alreadyClaimed = groupLedgerEvents({
      events: [...outflows, ...inflows],
      groups: [claimedGroup],
      outflowIds: [outflows[1]?.id ?? ""],
      inflowIds: [inflows[0]?.id ?? ""],
      now: T0,
    });

    expect(duplicate.outcome).toBe("invalid");
    expect(bothSides.outcome).toBe("invalid");
    expect(alreadyClaimed.outcome).toBe("invalid");
  });

  it("refuses an unpaired outflow and one paired by a non-null id", () => {
    const unpairedOutflow = {
      ...out("evt_unpaired", T0, 10_000),
      pairingStatus: "unpaired" as const,
    };
    const pairedOutflow = {
      ...out("evt_paired", T0, 10_000),
      pairingStatus: "paired" as const,
      pairedEventId: "evt_other",
    };
    const target = inn("evt_in", T0 + 1_000, 10_000);

    expect(
      groupOf([unpairedOutflow, target], [unpairedOutflow.id], [target.id])
        .outcome,
    ).toBe("invalid");
    expect(
      groupOf([pairedOutflow, target], [pairedOutflow.id], [target.id]).outcome,
    ).toBe("invalid");
  });

  it("refuses a dismissed outflow and a dismissed inflow", () => {
    const dismissedOutflow = {
      ...out("evt_dismissed_out", T0, 10_000),
      pairingStatus: "dismissed" as const,
    };
    const dismissedInflow = {
      ...inn("evt_dismissed_in", T0 + 1_000, 10_000),
      pairingStatus: "dismissed" as const,
    };
    const openInflow = inn("evt_open_in", T0 + 1_000, 10_000);
    const openOutflow = out("evt_open_out", T0, 10_000);

    expect(
      groupOf(
        [dismissedOutflow, openInflow],
        [dismissedOutflow.id],
        [openInflow.id],
      ).outcome,
    ).toBe("invalid");
    expect(
      groupOf(
        [openOutflow, dismissedInflow],
        [openOutflow.id],
        [dismissedInflow.id],
      ).outcome,
    ).toBe("invalid");
  });

  it("refuses a declared outflow as a group member", () => {
    const declaredOutflow = {
      ...out("evt_declared", T0, 10_000),
      pairingStatus: "disposed" as const,
    };
    const target = inn("evt_in", T0 + 1_000, 10_000);

    expect(
      groupOf([declaredOutflow, target], [declaredOutflow.id], [target.id])
        .outcome,
    ).toBe("invalid");
  });

  it("refuses a group with an empty side", () => {
    const { outflows, inflows } = makeConsolidationChain();
    const events = [...outflows, ...inflows];
    const noOutflows = groupLedgerEvents({
      events,
      groups: [],
      outflowIds: [],
      inflowIds: [inflows[0]?.id ?? ""],
      now: T0,
    });
    const noInflows = groupLedgerEvents({
      events,
      groups: [],
      outflowIds: [outflows[0]?.id ?? ""],
      inflowIds: [],
      now: T0,
    });

    expect(noOutflows.outcome).toBe("invalid");
    expect(noInflows.outcome).toBe("invalid");
  });

  it("records the inflows it re-decided so ungrouping can restore exactly those", () => {
    const receipt = inn("evt_receipt", T0 + 1_000, 10_000);
    const result = groupOf(
      [out("evt_out", T0, 10_000), paired(receipt)],
      ["evt_out"],
      ["evt_receipt"],
      ["evt_receipt"],
    );

    expect(result.outcome).toBe("written");

    if (result.outcome !== "written") {
      return;
    }

    expect(result.group.redecidedInflowIds).toEqual(["evt_receipt"]);
  });

  it("gives the same id to the same members", () => {
    const { outflows, inflows } = makeConsolidationChain();
    const first = groupOf(
      [...outflows, ...inflows],
      outflows.map((event) => event.id),
      inflows.map((event) => event.id),
    );
    const second = groupOf(
      [...outflows, ...inflows],
      [...outflows].reverse().map((event) => event.id),
      [...inflows].reverse().map((event) => event.id),
    );

    expect(first.outcome).toBe("written");
    expect(second.outcome).toBe("written");

    if (first.outcome !== "written" || second.outcome !== "written") {
      return;
    }

    expect(first.group.id).toBe(second.group.id);
  });
});

describe("ungroupLedgerEvents", () => {
  it("returns every member to pending and restores the receipts it re-decided", () => {
    const receipt = inn("evt_receipt", T0 + 2_000, 100_000);
    const grouped = groupOf(
      [out("evt_out", T0, 100_000), paired(receipt)],
      ["evt_out"],
      ["evt_receipt"],
      ["evt_receipt"],
    );

    expect(grouped.outcome).toBe("written");

    if (grouped.outcome !== "written") {
      return;
    }

    const result = ungroupLedgerEvents({
      events: grouped.events,
      groups: [grouped.group],
      groupId: grouped.group.id,
      now: T0 + 5_000,
    });

    expect(result).not.toBeNull();

    if (result === null) {
      return;
    }

    const outflow = result.events.find((event) => event.id === "evt_out");
    const restored = result.events.find((event) => event.id === "evt_receipt");

    expect(outflow).toMatchObject({
      type: "selfTransferOut",
      pairingStatus: "pending",
      pairedEventId: null,
    });
    expect(restored).toMatchObject({
      type: "unknownBasisAcquisition",
      amountMinor: null,
      basisProvenance: "unknown",
      classification: null,
      id: "evt_receipt",
      externalId: "evt_receipt",
    });
  });

  it("returns null for a group it does not hold", () => {
    expect(
      ungroupLedgerEvents({
        events: [],
        groups: [],
        groupId: "grp_missing",
        now: T0,
      }),
    ).toBeNull();
  });
});

describe("resolveGroups", () => {
  const groupFor = (outflowIds: string[], inflowIds: string[]) =>
    transferGroupSchema.parse({
      id: "grp_1",
      createdAt: T0,
      updatedAt: T0,
      outflowEventIds: outflowIds,
      inflowEventIds: inflowIds,
    });

  it("applies a group whose members are paired with no id", () => {
    const members = [
      paired(out("evt_out", T0, 100_000)),
      paired(inn("evt_in", T0 + 1, 100_000)),
    ];
    const groups = [groupFor(["evt_out"], ["evt_in"])];

    expect(resolveGroups(members, groups)).toHaveLength(1);
  });

  it("ignores a group naming a missing, non-transfer, duplicated or excess member", () => {
    const members = [
      paired(out("evt_out", T0, 100_000)),
      paired(inn("evt_in", T0 + 1, 100_000)),
      paired(inn("evt_in_2", T0 + 2, 100_000)),
    ];

    expect(
      resolveGroups(members, [groupFor(["evt_missing"], ["evt_in"])]),
    ).toEqual([]);
    expect(
      resolveGroups(members, [groupFor(["evt_in"], ["evt_in_2"])]),
    ).toEqual([]);
    expect(
      resolveGroups(members, [groupFor(["evt_out", "evt_out"], ["evt_in"])]),
    ).toEqual([]);
    expect(
      resolveGroups(members, [groupFor(["evt_out"], ["evt_in", "evt_in_2"])]),
    ).toEqual([]);
  });

  it("ignores a group whose member is paired by a non-null id", () => {
    const members = [
      {
        ...out("evt_out", T0, 100_000),
        pairingStatus: "paired" as const,
        pairedEventId: "evt_in",
      },
      {
        ...inn("evt_in", T0 + 1, 100_000),
        pairingStatus: "paired" as const,
        pairedEventId: "evt_out",
      },
    ];

    expect(resolveGroups(members, [groupFor(["evt_out"], ["evt_in"])])).toEqual(
      [],
    );
  });

  it("separates two groups by id when their creation times agree", () => {
    const members = [
      paired(out("evt_out", T0, 100_000)),
      paired(inn("evt_in", T0 + 1, 100_000)),
    ];
    const first = transferGroupSchema.parse({
      ...groupFor(["evt_out"], ["evt_in"]),
      id: "grp_a",
      createdAt: T0,
    });
    const second = transferGroupSchema.parse({
      ...groupFor(["evt_out"], ["evt_in"]),
      id: "grp_b",
      createdAt: T0,
    });

    expect(
      resolveGroups(members, [second, first]).map((group) => group.group.id),
    ).toEqual(["grp_a"]);
    expect(
      resolveGroups(members, [first, second]).map((group) => group.group.id),
    ).toEqual(["grp_a"]);
  });

  it("gives an event to one group only, in createdAt then id order", () => {
    const members = [
      paired(out("evt_out", T0, 100_000)),
      paired(inn("evt_in", T0 + 1, 100_000)),
    ];
    const first = transferGroupSchema.parse({
      ...groupFor(["evt_out"], ["evt_in"]),
      id: "grp_a",
      createdAt: T0,
    });
    const second = transferGroupSchema.parse({
      ...groupFor(["evt_out"], ["evt_in"]),
      id: "grp_b",
      createdAt: T0 + 1,
    });

    const resolved = resolveGroups(members, [second, first]);

    expect(resolved).toHaveLength(1);
    expect(resolved[0]?.group.id).toBe("grp_a");
  });
});
