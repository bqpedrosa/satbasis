import { describe, expect, it } from "vitest";
import { ledgerEventSchema } from "../contract";
import brokenPair from "./fixtures/broken-pair.json";
import multiBuySingleSell from "./fixtures/multi-buy-single-sell.json";
import openingAndOrder from "./fixtures/opening-and-order.json";
import pairedFee from "./fixtures/paired-fee.json";
import partialResidual from "./fixtures/partial-residual.json";
import twoPendingSides from "./fixtures/two-pending-sides.json";
import unbackedDisposal from "./fixtures/unbacked-disposal.json";
import { computeLots, FIFO_LOT_STRATEGY } from "./index";

const GOLDEN_FIXTURES = [
  { name: "opening and total order", fixture: openingAndOrder },
  {
    name: "multi-buy single-sell with an unpaired outflow",
    fixture: multiBuySingleSell,
  },
  { name: "partial consumption and its residual", fixture: partialResidual },
  { name: "a fee-bearing paired transfer", fixture: pairedFee },
  { name: "two pending sides", fixture: twoPendingSides },
  { name: "a broken pair read as pending", fixture: brokenPair },
  {
    name: "a disposal larger than the log establishes",
    fixture: unbackedDisposal,
  },
];

describe("golden lots fixtures", () => {
  for (const { name, fixture } of GOLDEN_FIXTURES) {
    it(`${name} matches its committed lots`, () => {
      const events = ledgerEventSchema.array().parse(fixture.events);

      expect(computeLots(events, FIFO_LOT_STRATEGY, [])).toEqual(
        fixture.expected,
      );
    });
  }
});
