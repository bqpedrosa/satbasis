import { describe, expect, it } from "vitest";
import type { LedgerEvent } from "../contract";
import {
  makeConsolidationChain,
  makeExcessPair,
  makeShortfallMovement,
  makeUnbackedShortfallMovement,
} from "../fixtures";
import { groupLedgerEvents, type TransferGroup } from "../ledger";
import { computeLots } from "./compute-lots";
import { FIFO_LOT_STRATEGY } from "./strategy";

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
        feeResidualSats: 0,
        feeResidualBasisMinor: null,
      },
    ]);
  });

  it("divides a drawn piece across an inflow boundary with the floor rule and keeps the fee's residual", () => {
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

describe("the accepted shortfall", () => {
  it("consumes the residual and reports it with the tail of the draw's basis", () => {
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
        feeResidualSats: 7_000,
        feeResidualBasisMinor: 700,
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

  it("recomputes the residual from a member's corrected fee without a migration", () => {
    const { events, group } = groupShortfall();
    const corrected = events.map((event) =>
      event.id === "evt_shortfall_out_3" && event.type === "selfTransferOut"
        ? { ...event, feeSats: 0 }
        : event,
    );
    const lots = computeLots(corrected, FIFO_LOT_STRATEGY, [group]);

    expect(lots.movements[0]?.feeResidualSats).toBe(8_000);
  });

  it("never writes the residual onto a member's fee", () => {
    const { events, group } = groupShortfall();
    computeLots(events, FIFO_LOT_STRATEGY, [group]);

    for (const event of events) {
      if (event.type === "selfTransferOut") {
        expect(event.feeSats).toBe(1_000);
      }
    }
  });

  it("reports no basis for a residual its source could not back", () => {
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
        feeResidualSats: 9_000,
        feeResidualBasisMinor: null,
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
    expect(lots.movements[0]?.feeResidualSats).toBe(0);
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
