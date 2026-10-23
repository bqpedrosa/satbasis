import { describe, expect, it } from "vitest";
import { makeLotFixture } from "../test/lots";
import { FIFO_LOT_STRATEGY } from "./strategy";

describe("FIFO_LOT_STRATEGY", () => {
  it("selects the lots in the order it is given them", () => {
    const lots = [
      makeLotFixture({ acquisitionEventId: "evt_later", acquiredAt: 2_000 }),
      makeLotFixture({ acquisitionEventId: "evt_earlier", acquiredAt: 1_000 }),
    ];

    expect(FIFO_LOT_STRATEGY.select(lots)).toEqual(lots);
  });

  it("returns its own array rather than the one it was given", () => {
    const lots = [makeLotFixture({ acquisitionEventId: "evt_a" })];

    expect(FIFO_LOT_STRATEGY.select(lots)).not.toBe(lots);
  });
});
