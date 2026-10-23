import { describe, expect, it } from "vitest";
import { makeLotFixture as makeTestLot } from "../test/lots";
import { allocateBasis, drawLots, openLotsOnly } from "./consume";
import { FIFO_LOT_STRATEGY, type Lot } from "./index";

describe("allocateBasis", () => {
  it("leaves an unknown basis unknown", () => {
    expect(allocateBasis(null, 300, 250)).toBeNull();
  });

  it("takes a whole lot's basis without dividing", () => {
    expect(allocateBasis(1_000, 300, 300)).toBe(1_000);
    expect(allocateBasis(1_000, 300, 400)).toBe(1_000);
  });

  it("floors a partial allocation proportionally by sats", () => {
    expect(allocateBasis(1_000, 300, 250)).toBe(833);
    expect(allocateBasis(1_000, 300, 1)).toBe(3);
  });

  it("keeps an exact division exact", () => {
    expect(allocateBasis(1_000, 300, 150)).toBe(500);
  });

  it("allocates nothing for a zero draw", () => {
    expect(allocateBasis(1_000, 300, 0)).toBe(0);
  });

  it("floors exactly beyond the range a double multiplies without rounding", () => {
    expect(allocateBasis(Number.MAX_SAFE_INTEGER, 3, 2)).toBe(
      6_004_799_503_160_660,
    );
  });
});

describe("drawLots", () => {
  it("draws the earliest open lot first", () => {
    const first = makeTestLot({ acquisitionEventId: "evt_first" });
    const second = makeTestLot({
      acquisitionEventId: "evt_second",
      acquiredAt: 2_000,
    });

    const { draws } = drawLots([first, second], 1_500, FIFO_LOT_STRATEGY);

    expect(draws.map((draw) => draw.lot)).toEqual([first, second]);
    expect(draws.map((draw) => draw.sats)).toEqual([1_000, 500]);
    expect(first.satsRemaining).toBe(0);
    expect(second.satsRemaining).toBe(500);
  });

  it("takes a partial draw's basis by the floor rule", () => {
    const lot = makeTestLot({
      sats: 300,
      satsRemaining: 300,
      basisMinor: 1_000,
    });

    const { draws } = drawLots([lot], 250, FIFO_LOT_STRATEGY);

    expect(draws).toEqual([
      {
        lot,
        satsBefore: 300,
        basisBefore: 1_000,
        sats: 250,
        basis: 833,
      },
    ]);
    expect(lot.satsRemaining).toBe(50);
    expect(lot.basisMinor).toBe(167);
  });

  it("takes a whole lot's basis and closes it", () => {
    const lot = makeTestLot({ satsRemaining: 250, basisMinor: 1_000 });

    const { draws, unbackedSats } = drawLots([lot], 250, FIFO_LOT_STRATEGY);

    expect(draws[0]?.basis).toBe(1_000);
    expect(lot.satsRemaining).toBe(0);
    expect(lot.basisMinor).toBe(0);
    expect(unbackedSats).toBe(0);
  });

  it("draws an unknown-basis lot without inventing a basis", () => {
    const lot = makeTestLot({ basisMinor: null, basisProvenance: "unknown" });

    const { draws } = drawLots([lot], 400, FIFO_LOT_STRATEGY);

    expect(draws[0]?.basis).toBeNull();
    expect(lot.satsRemaining).toBe(600);
    expect(lot.basisMinor).toBeNull();
  });

  it("reports the sats no lot backs", () => {
    const lot = makeTestLot({ satsRemaining: 400, basisMinor: 2_000 });

    const { draws, unbackedSats } = drawLots([lot], 1_000, FIFO_LOT_STRATEGY);

    expect(draws).toHaveLength(1);
    expect(unbackedSats).toBe(600);
    expect(lot.satsRemaining).toBe(0);
  });

  it("skips a lot with no remaining sats", () => {
    const closed = makeTestLot({ sats: 100, satsRemaining: 0, basisMinor: 0 });
    const open = makeTestLot({ acquisitionEventId: "evt_open" });

    const { draws } = drawLots([closed, open], 100, FIFO_LOT_STRATEGY);

    expect(draws.map((draw) => draw.lot)).toEqual([open]);
  });

  it("draws in the order the strategy selects", () => {
    const first = makeTestLot({ acquisitionEventId: "evt_first" });
    const second = makeTestLot({
      acquisitionEventId: "evt_second",
      acquiredAt: 2_000,
    });
    const reverse = {
      select: (lots: readonly Lot[]) => [...lots].reverse(),
    };

    const { draws } = drawLots([first, second], 100, reverse);

    expect(draws[0]?.lot).toBe(second);
    expect(first.satsRemaining).toBe(1_000);
    expect(second.satsRemaining).toBe(900);
  });
});

describe("openLotsOnly", () => {
  it("drops a lot with no remaining sats and keeps the open ones", () => {
    const closed = makeTestLot({ sats: 100, satsRemaining: 0, basisMinor: 0 });
    const open = makeTestLot({ acquisitionEventId: "evt_open" });

    expect(openLotsOnly([closed, open])).toEqual([open]);
  });
});
