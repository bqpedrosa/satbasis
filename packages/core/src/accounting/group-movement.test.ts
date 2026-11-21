import { describe, expect, it } from "vitest";
import type {
  AcquisitionEvent,
  LedgerEvent,
  SelfTransferInEvent,
  SelfTransferOutEvent,
} from "../contract";
import {
  makeConsolidationChain,
  makeExcessPair,
  makeShortfallMovement,
  makeUnbackedShortfallMovement,
} from "../fixtures";
import {
  groupLedgerEvents,
  planMovement,
  readMovement,
  type TransferGroup,
  transferGroupSchema,
} from "../ledger";
import {
  makeInflow,
  makeOutflow,
  makeUnknownBasisAcquisition,
} from "../test/ledger-events";
import { computeLots } from "./compute-lots";
import { FIFO_LOT_STRATEGY } from "./strategy";
import {
  advanceTo,
  createLotState,
  holdingsSats,
  initialMovements,
  orderLog,
} from "./walk";

const T0 = 1_700_000_000_000;
const NOW = T0 + 10 * 86_400_000;

const groupConsolidation = () => {
  const chain = makeConsolidationChain();
  const result = groupLedgerEvents({
    events: chain.events,
    groups: [],
    outflowIds: chain.outflows.map((event) => event.id),
    inflowIds: chain.inflows.map((event) => event.id),
    now: NOW,
  });

  if (result.outcome !== "written") {
    throw new Error("the fixture must group");
  }

  return { chain, ...result };
};

const groupShortfall = () => {
  const movement = makeShortfallMovement();
  const result = groupLedgerEvents({
    events: movement.events,
    groups: [],
    outflowIds: movement.outflows.map((event) => event.id),
    inflowIds: movement.inflows.map((event) => event.id),
    now: NOW,
  });

  if (result.outcome !== "written") {
    throw new Error("the fixture must group");
  }

  return { movement, ...result };
};

const CO_SPEND_TXID = "aa".repeat(32);
const CO_SPEND_TIME = T0;

const coSpend = (): {
  events: LedgerEvent[];
  outflows: SelfTransferOutEvent[];
  inflow: SelfTransferInEvent;
} => {
  const acquisitions: AcquisitionEvent[] = [1, 2].map((index) => ({
    id: `evt_co_buy_${index}`,
    type: "acquisition",
    occurredAt: CO_SPEND_TIME + index,
    updatedAt: CO_SPEND_TIME + index,
    settlementCurrency: "EUR",
    sats: 100_000,
    feeSats: null,
    description: null,
    note: null,
    sourceId: "src_exchange",
    sourceLabel: "Exchange",
    counterparty: null,
    externalId: `buy_${index}`,
    txid: null,
    amountMinor: 10_000,
    basisProvenance: "recorded",
    classification: null,
  }));
  const outflows: SelfTransferOutEvent[] = [1, 2].map((index) => ({
    id: `evt_co_out_${index}`,
    type: "selfTransferOut",
    occurredAt: CO_SPEND_TIME + 1_000,
    updatedAt: CO_SPEND_TIME + 1_000,
    settlementCurrency: "EUR",
    sats: 100_000,
    feeSats: 1_000,
    description: null,
    note: null,
    sourceId: "src_exchange",
    sourceLabel: "Exchange",
    counterparty: null,
    externalId: `send_${index}`,
    txid: CO_SPEND_TXID,
    pairingStatus: "pending",
    pairedEventId: null,
  }));
  const inflow: SelfTransferInEvent = {
    id: "evt_co_in",
    type: "selfTransferIn",
    occurredAt: CO_SPEND_TIME + 2_000,
    updatedAt: CO_SPEND_TIME + 2_000,
    settlementCurrency: "EUR",
    sats: 199_000,
    feeSats: null,
    description: null,
    note: null,
    sourceId: "src_cold",
    sourceLabel: "Cold storage",
    counterparty: null,
    externalId: "receive_1",
    txid: CO_SPEND_TXID,
    pairingStatus: "pending",
    pairedEventId: null,
  };

  return { events: [...acquisitions, ...outflows, inflow], outflows, inflow };
};

const groupCoSpend = () => {
  const chain = coSpend();
  const result = groupLedgerEvents({
    events: chain.events,
    groups: [],
    outflowIds: chain.outflows.map((event) => event.id),
    inflowIds: [chain.inflow.id],
    now: NOW,
  });

  if (result.outcome !== "written") {
    throw new Error("the fixture must group");
  }

  return { chain, ...result };
};

const shuffled = (
  events: readonly LedgerEvent[],
  seed: number,
): LedgerEvent[] => {
  const copy = [...events];
  let state = seed;

  for (let index = copy.length - 1; index > 0; index -= 1) {
    state = (state * 1_103_515_245 + 12_345) % 2_147_483_647;
    const swap = state % (index + 1);
    const left = copy[index] as LedgerEvent;
    copy[index] = copy[swap] as LedgerEvent;
    copy[swap] = left;
  }

  return copy;
};

describe("a balanced consolidation", () => {
  it("holds the placed slices with their own acquisitions and realises nothing", () => {
    const { events, group } = groupConsolidation();
    const lots = computeLots(events, FIFO_LOT_STRATEGY, [group]);

    expect(lots.pendingOutflowSats).toBe(0);
    expect(lots.brokenPairEventIds).toEqual([]);
    expect(lots.unbackedSats).toBe(0);
    expect(lots.lots.reduce((total, lot) => total + lot.satsRemaining, 0)).toBe(
      1_485_000,
    );
    expect(lots.totalBasisMinor).toBe(228_690);
    expect(lots.unknownBasisSats).toBe(99_000);
    expect(lots.lots).toHaveLength(16);
    expect(lots.lots.every((lot) => lot.sourceId === "src_cold")).toBe(true);
    expect(lots.lots.map((lot) => lot.acquisitionEventId).sort()).toEqual(
      [
        "evt_buy_1",
        "evt_buy_2",
        "evt_buy_3",
        "evt_buy_4",
        "evt_buy_5",
        "evt_buy_6",
        "evt_buy_7",
        "evt_buy_8",
        "evt_buy_8",
        "evt_buy_9",
        "evt_buy_10",
        "evt_buy_11",
        "evt_buy_12",
        "evt_buy_13",
        "evt_buy_14",
        "evt_unknown_15",
      ].sort(),
    );
    expect(lots.movements).toEqual([
      {
        groupId: group.id,
        outflowSats: 1_500_000,
        outflowNetSats: 1_485_000,
        inflowSats: 1_485_000,
        unplacedSats: 0,
        unplacedBasisMinor: null,
      },
    ]);
  });

  it("divides a drawn piece across an inflow boundary with the floor rule", () => {
    const { events, group } = groupConsolidation();
    const lots = computeLots(events, FIFO_LOT_STRATEGY, [group]);
    const eighth = lots.lots.filter(
      (lot) => lot.acquisitionEventId === "evt_buy_8",
    );

    expect(eighth.map((lot) => lot.satsRemaining)).toEqual([49_500, 49_500]);
    expect(eighth.map((lot) => lot.basisMinor)).toEqual([8_415, 8_415]);
    expect(
      eighth.reduce((total, lot) => total + (lot.basisMinor ?? 0), 0),
    ).toBe(16_830);
    expect(lots.totalBasisMinor).toBe(228_690);
  });

  it("keeps a slice of a lot with no recorded basis null instead of inventing one", () => {
    const { events, group } = groupConsolidation();
    const lots = computeLots(events, FIFO_LOT_STRATEGY, [group]);
    const unbased = lots.lots.filter((lot) => lot.basisMinor === null);

    expect(unbased).toHaveLength(1);
    expect(unbased[0]?.satsRemaining).toBe(99_000);
    expect(unbased[0]?.acquisitionEventId).toBe("evt_unknown_15");
    expect(unbased[0]?.basisProvenance).toBe("unknown");
  });

  it("means the same lots whatever order the log arrives in", () => {
    const { events, group } = groupConsolidation();
    const expected = computeLots(events, FIFO_LOT_STRATEGY, [group]);

    for (let seed = 1; seed <= 5; seed += 1) {
      expect(
        computeLots(shuffled(events, seed), FIFO_LOT_STRATEGY, [group]),
      ).toEqual(expected);
    }
  });

  it("consumes each fee once and adds no fee event", () => {
    const { chain, events, group } = groupConsolidation();
    const before = computeLots(chain.events, FIFO_LOT_STRATEGY, []);
    const after = computeLots(events, FIFO_LOT_STRATEGY, [group]);
    const holdings = (lots: ReturnType<typeof computeLots>): number =>
      lots.lots.reduce((total, lot) => total + lot.satsRemaining, 0);

    expect(holdings(before) - holdings(after)).toBe(1_500_000);
    expect(after.lots.some((lot) => lot.satsRemaining <= 0)).toBe(false);
    expect(events.filter((event) => event.type === "disposal")).toHaveLength(0);
    expect(
      events
        .filter(
          (event) =>
            event.type === "selfTransferOut" &&
            chain.outflows.some((outflow) => outflow.id === event.id),
        )
        .every(
          (event) =>
            event.type === "selfTransferOut" && event.feeSats === 1_000,
        ),
    ).toBe(true);
  });
});

describe("a transaction that writes two outflow events", () => {
  it("reads the fee once, at the transaction's first outflow", () => {
    const { chain, events, group } = groupCoSpend();
    const lots = computeLots(events, FIFO_LOT_STRATEGY, [group]);

    expect(lots.movements).toEqual([
      {
        groupId: group.id,
        outflowSats: 200_000,
        outflowNetSats: 199_000,
        inflowSats: 199_000,
        unplacedSats: 0,
        unplacedBasisMinor: null,
      },
    ]);
    expect(lots.lots.reduce((total, lot) => total + lot.satsRemaining, 0)).toBe(
      199_000,
    );
    expect(chain.outflows).toHaveLength(2);
  });

  it("agrees with the movement reading for the same members", () => {
    const { chain, events, group } = groupCoSpend();
    const reading = readMovement([...chain.outflows, chain.inflow]);
    const lots = computeLots(events, FIFO_LOT_STRATEGY, [group]);
    const movement = lots.movements[0];

    expect(reading.outcome).toBe("accepted");

    if (reading.outcome !== "accepted" || movement === undefined) {
      return;
    }

    expect(movement.outflowNetSats).toBe(reading.outflowNetSats);
    expect(movement.unplacedSats).toBe(reading.unplacedSats);
  });
});

describe("the accepted shortfall", () => {
  it("reports the unplaced sats with the tail of the draw's basis", () => {
    const { events, group } = groupShortfall();
    const lots = computeLots(events, FIFO_LOT_STRATEGY, [group]);

    expect(lots.lots.reduce((total, lot) => total + lot.satsRemaining, 0)).toBe(
      290_000,
    );
    expect(lots.totalBasisMinor).toBe(29_000);
    expect(lots.movements).toEqual([
      {
        groupId: group.id,
        outflowSats: 300_000,
        outflowNetSats: 297_000,
        inflowSats: 290_000,
        unplacedSats: 7_000,
        unplacedBasisMinor: 700,
      },
    ]);
  });

  it("resolves the receipt's unknown basis by the placed sats only", () => {
    const { movement, events, group } = groupShortfall();
    const ungrouped = computeLots(movement.events, FIFO_LOT_STRATEGY, []);
    const grouped = computeLots(events, FIFO_LOT_STRATEGY, [group]);

    expect(ungrouped.unknownBasisSats).toBe(290_000);
    expect(grouped.unknownBasisSats).toBe(0);
  });

  it("recomputes the unplaced sats from a member's corrected fee without a migration", () => {
    const { events, group } = groupShortfall();
    const corrected = events.map((event) =>
      event.id === "evt_shortfall_out_3" && event.type === "selfTransferOut"
        ? { ...event, feeSats: 0 }
        : event,
    );
    const lots = computeLots(corrected, FIFO_LOT_STRATEGY, [group]);

    expect(lots.movements[0]?.unplacedSats).toBe(8_000);
  });

  it("never writes the unplaced sats onto a member's fee", () => {
    const { events, group } = groupShortfall();
    computeLots(events, FIFO_LOT_STRATEGY, [group]);

    for (const event of events) {
      if (event.type === "selfTransferOut") {
        expect(event.feeSats).toBe(1_000);
      }
    }
  });

  it("reports no basis for unplaced sats its source could not back", () => {
    const movement = makeUnbackedShortfallMovement();
    const result = groupLedgerEvents({
      events: movement.events,
      groups: [],
      outflowIds: movement.outflows.map((event) => event.id),
      inflowIds: movement.inflows.map((event) => event.id),
      now: NOW,
    });

    if (result.outcome !== "written") {
      throw new Error("the fixture must group");
    }

    const lots = computeLots(result.events, FIFO_LOT_STRATEGY, [result.group]);

    expect(lots.movements).toEqual([
      {
        groupId: result.group.id,
        outflowSats: 100_000,
        outflowNetSats: 99_000,
        inflowSats: 90_000,
        unplacedSats: 9_000,
        unplacedBasisMinor: null,
      },
    ]);
    expect(lots.unbackedSats).toBe(50_000);
  });
});

describe("the 1:1 path", () => {
  it("refuses an excess pair and pairs a balancing one", () => {
    const excess = makeExcessPair();
    const refused = computeLots(excess.events, FIFO_LOT_STRATEGY, []);

    expect(
      refused.lots.reduce((total, lot) => total + lot.satsRemaining, 0),
    ).toBe(200_000);

    const pair = {
      ...excess.outflow,
      pairingStatus: "paired" as const,
      pairedEventId: excess.inflow.id,
    };
    const inflow = {
      ...excess.inflow,
      sats: 99_000,
      pairingStatus: "paired" as const,
      pairedEventId: pair.id,
    };
    const lots = computeLots(
      [excess.events[0] as LedgerEvent, pair, inflow],
      FIFO_LOT_STRATEGY,
      [],
    );

    expect(lots.lots.reduce((total, lot) => total + lot.satsRemaining, 0)).toBe(
      99_000,
    );
    expect(lots.brokenPairEventIds).toEqual([]);
  });

  it("accepts the same two events as the n = m = 1 group", () => {
    const excess = makeExcessPair();
    const inflow = { ...excess.inflow, sats: 99_000 };
    const result = groupLedgerEvents({
      events: [excess.events[0] as LedgerEvent, excess.outflow, inflow],
      groups: [],
      outflowIds: [excess.outflow.id],
      inflowIds: [inflow.id],
      now: NOW,
    });

    expect(result.outcome).toBe("written");

    if (result.outcome !== "written") {
      return;
    }

    const lots = computeLots(result.events, FIFO_LOT_STRATEGY, [result.group]);

    expect(lots.lots.reduce((total, lot) => total + lot.satsRemaining, 0)).toBe(
      99_000,
    );
    expect(lots.movements[0]?.unplacedSats).toBe(0);
  });
});

describe("a group record that does not apply", () => {
  it("throws nothing and leaves its members on the broken-pair reading", () => {
    const { events, group } = groupConsolidation();
    const bogus: TransferGroup = {
      ...group,
      inflowEventIds: ["evt_missing"],
    };
    const lots = computeLots(events, FIFO_LOT_STRATEGY, [bogus]);

    expect(lots.movements).toEqual([]);
    const memberIds = new Set([
      ...group.outflowEventIds,
      ...group.inflowEventIds,
    ]);

    expect(lots.brokenPairEventIds.sort()).toEqual(
      events
        .filter((event) => memberIds.has(event.id))
        .map((event) => event.id)
        .sort(),
    );
  });
});

describe("a walk state built without summaries", () => {
  it("places a group's sats and records no residual", () => {
    const { events, group } = groupShortfall();
    const walk = orderLog(events, FIFO_LOT_STRATEGY, [group]);
    const state = createLotState();

    advanceTo(state, walk, 0, Number.MAX_SAFE_INTEGER);

    expect(state.movements).toEqual([]);
    expect(holdingsSats(state)).toBe(290_000);
  });

  it("reports a group it cannot accept with zeros", () => {
    const excess = makeExcessPair();
    const members = [excess.outflow, excess.inflow];
    const group = transferGroupSchema.parse({
      id: "grp_excess",
      createdAt: NOW,
      updatedAt: NOW,
      outflowEventIds: [excess.outflow.id],
      inflowEventIds: [excess.inflow.id],
    });
    const walk = {
      ordered: excess.events,
      byId: new Map(excess.events.map((event) => [event.id, event])),
      strategy: FIFO_LOT_STRATEGY,
      groups: [
        {
          group,
          plan: planMovement(members),
          members,
          inflowById: new Map([[excess.inflow.id, excess.inflow]]),
        },
      ],
      memberGroup: new Map(),
    };

    expect(initialMovements(walk)).toEqual([
      {
        groupId: "grp_excess",
        outflowSats: 0,
        outflowNetSats: 0,
        inflowSats: 0,
        unplacedSats: 0,
        unplacedBasisMinor: null,
        residualBasisMinor: 0,
        residualSats: 0,
        residualUnknownBasisSats: 0,
      },
    ]);
  });
});

describe("a movement whose source recorded no basis", () => {
  it("reports the unplaced sats with no basis", () => {
    const receipt = makeUnknownBasisAcquisition({
      id: "evt_no_basis",
      sats: 100_000,
      sourceId: "src_strike",
      sourceLabel: "Strike",
    });
    const outflow = makeOutflow({ id: "evt_out", sats: 100_000, feeSats: 0 });
    const inflow = makeInflow({ id: "evt_in", sats: 50_000 });
    const result = groupLedgerEvents({
      events: [receipt, outflow, inflow],
      groups: [],
      outflowIds: [outflow.id],
      inflowIds: [inflow.id],
      now: NOW,
    });

    if (result.outcome !== "written") {
      throw new Error("the fixture must group");
    }

    const lots = computeLots(result.events, FIFO_LOT_STRATEGY, [result.group]);

    expect(lots.movements[0]?.unplacedSats).toBe(50_000);
    expect(lots.movements[0]?.unplacedBasisMinor).toBeNull();
  });
});
