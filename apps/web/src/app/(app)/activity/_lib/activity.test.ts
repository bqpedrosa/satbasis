import { groupLedgerEvents } from "@zk-sats/core";
import { makeConsolidationChain, makeExcessPair } from "@zk-sats/core/fixtures";
import { describe, expect, it } from "vitest";
import { makeDemoLedgerEvents } from "@/mocks";
import {
  balancesSingly,
  buildLedgerMovements,
  getFiatAmountMinor,
  getGroupCandidates,
  getPairCandidates,
  isOpenTransfer,
  isUnpairedTransfer,
} from "./activity";

describe("buildLedgerMovements", () => {
  it("collapses a paired transfer into a single row", () => {
    const events = makeDemoLedgerEvents();
    const movements = buildLedgerMovements(events);
    const paired = movements.find(
      (movement) => movement.event.id === "evt_transfer_out_paired",
    );

    expect(movements).toHaveLength(events.length - 1);
    expect(paired?.counterpart?.id).toBe("evt_transfer_in_paired");
    expect(
      movements.some(
        (movement) => movement.event.id === "evt_transfer_in_paired",
      ),
    ).toBe(false);
  });
});

describe("getPairCandidates", () => {
  it("offers unpaired transfers of the opposite direction", () => {
    const events = makeDemoLedgerEvents();
    const out = events.find(
      (event) => event.id === "evt_transfer_out_unpaired",
    );

    expect(out && getPairCandidates(out, events).map((c) => c.id)).toEqual([
      "evt_transfer_in_unpaired",
    ]);
  });

  it("returns nothing for a non-transfer event", () => {
    const events = makeDemoLedgerEvents();
    const acquisition = events.find((event) => event.type === "acquisition");

    expect(acquisition && getPairCandidates(acquisition, events)).toEqual([]);
  });
});

describe("getFiatAmountMinor", () => {
  it("signs acquisitions out and disposals in", () => {
    const events = makeDemoLedgerEvents();
    const acquisition = events.find((event) => event.type === "acquisition");
    const disposal = events.find((event) => event.type === "disposal");

    expect(acquisition && getFiatAmountMinor(acquisition)).toBe(-6_500);
    expect(disposal && getFiatAmountMinor(disposal)).toBe(6_200);
  });

  it("returns null when there is no fiat amount", () => {
    const events = makeDemoLedgerEvents();
    const transfer = events.find((event) => event.type === "selfTransferOut");

    expect(transfer && getFiatAmountMinor(transfer)).toBeNull();
  });
});

describe("isUnpairedTransfer", () => {
  it("is true only for a transfer without a counterpart", () => {
    const events = makeDemoLedgerEvents();
    const unpaired = events.find(
      (event) => event.id === "evt_transfer_out_unpaired",
    );
    const paired = events.find(
      (event) => event.id === "evt_transfer_out_paired",
    );

    expect(unpaired && isUnpairedTransfer(unpaired)).toBe(true);
    expect(paired && isUnpairedTransfer(paired)).toBe(false);
  });
});

describe("a grouped movement", () => {
  const grouped = () => {
    const chain = makeConsolidationChain();
    const result = groupLedgerEvents({
      events: chain.events,
      groups: [],
      outflowIds: chain.outflows.map((event) => event.id),
      inflowIds: chain.inflows.map((event) => event.id),
      now: 1_700_000_000_000,
    });

    if (result.outcome !== "written") {
      throw new Error("the fixture must group");
    }

    return { ...chain, group: result.group };
  };

  it("hides a member inflow and marks every row with its group", () => {
    const { events, group, inflows, outflows } = grouped();
    const movements = buildLedgerMovements(events, [group]);

    expect(
      movements.some((movement) => movement.event.id === inflows[0]?.id),
    ).toBe(false);
    expect(
      movements.find((movement) => movement.event.id === outflows[0]?.id)
        ?.group,
    ).toEqual(group);
    expect(
      movements.every((movement) => movement.event.id !== inflows[0]?.id),
    ).toBe(true);
  });

  it("offers no pairing or grouping for a member", () => {
    const { events, group, outflows } = grouped();
    const outflow = outflows[0];

    expect(group.outflowEventIds).toContain(outflow?.id);
    expect(outflow && getPairCandidates(outflow, events, [group])).toEqual([]);
    expect(outflow && getGroupCandidates(outflow, events, [group])).toEqual([]);
  });

  it("offers every unclaimed transfer and a re-decidable receipt as a group candidate", () => {
    const chain = makeConsolidationChain();
    const outflow = chain.outflows[0];

    if (outflow === undefined) {
      throw new Error("the fixture must carry an outflow");
    }

    const receipt = {
      ...chain.inflows[0],
      id: "evt_receipt",
      type: "unknownBasisAcquisition" as const,
      amountMinor: null,
      basisProvenance: "unknown" as const,
      classification: null,
    };
    const valuedReceipt = {
      ...receipt,
      id: "evt_valued_receipt",
      amountMinor: 10_000,
      basisProvenance: "user" as const,
    };
    const events = [outflow, receipt, valuedReceipt];
    const candidates = getGroupCandidates(outflow, events);

    expect(candidates.map((candidate) => candidate.id)).toEqual([
      "evt_receipt",
    ]);
  });

  it("offers both directions, which the pair rule would refuse", () => {
    const { events, outflows } = makeConsolidationChain();
    const outflow = outflows[0];

    if (outflow === undefined) {
      throw new Error("the fixture must carry an outflow");
    }

    expect(
      getGroupCandidates(outflow, events).some(
        (candidate) => candidate.id === outflows[1]?.id,
      ),
    ).toBe(true);
    expect(
      getGroupCandidates(outflow, events).some(
        (candidate) => candidate.type === "selfTransferIn",
      ),
    ).toBe(true);
  });

  it("offers nothing for a candidate another row already pairs by id", () => {
    const { outflows, inflows } = makeConsolidationChain();
    const outflow = outflows[0];
    const open = inflows[0];

    if (outflow === undefined || open === undefined) {
      throw new Error("the fixture must carry an outflow and an inflow");
    }

    const claimed = {
      ...open,
      id: "evt_claimed_in",
      pairedEventId: outflow.id,
    };

    expect(claimed.pairingStatus).toBe("pending");
    expect(claimed.pairedEventId).not.toBeNull();
    expect(
      getGroupCandidates(outflow, [outflow, claimed, open]).map(
        (candidate) => candidate.id,
      ),
    ).toEqual([open.id]);
  });

  it("offers nothing for an unpaired row, which is never a group member", () => {
    const events = makeDemoLedgerEvents();
    const transfer = events.find(
      (event) => event.id === "evt_transfer_out_unpaired",
    );

    if (transfer === undefined) {
      throw new Error("the fixture must carry an unpaired outflow");
    }

    expect(isOpenTransfer(transfer)).toBe(false);
    expect(getGroupCandidates(transfer, events)).toEqual([]);
  });

  it("says a single counterpart cannot balance an excess pair", () => {
    const { outflow, inflow } = makeExcessPair();

    expect(balancesSingly(outflow, [inflow])).toBe(false);
  });
});
