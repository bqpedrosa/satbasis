import { describe, expect, it } from "vitest";
import {
  fxSeriesSchema,
  ledgerEventSchema,
  priceSeriesSchema,
} from "../contract";
import { parseRange } from "../range";
import estimatedBasis from "./fixtures/valuation/estimated-basis.json";
import fxMixed from "./fixtures/valuation/fx-mixed.json";
import laggingHead from "./fixtures/valuation/lagging-head.json";
import mixedCurrency from "./fixtures/valuation/mixed-currency.json";
import moneyRules from "./fixtures/valuation/money-rules.json";
import noUsablePrice from "./fixtures/valuation/no-usable-price.json";
import purchaseInsideWindow from "./fixtures/valuation/purchase-inside-window.json";
import singleBuy from "./fixtures/valuation/single-buy.json";
import { referenceTime } from "./index";
import { unrealisedGain, valueSeries } from "./valuation";

const GOLDEN_FIXTURES = [
  { name: "a single purchase", fixture: singleBuy },
  {
    name: "a purchase inside the window",
    fixture: purchaseInsideWindow,
  },
  { name: "a head that lags the log", fixture: laggingHead },
  { name: "an estimated basis", fixture: estimatedBasis },
  { name: "no usable price", fixture: noUsablePrice },
  { name: "a log whose currencies differ", fixture: mixedCurrency },
  { name: "a rate and a quotient that both round", fixture: moneyRules },
  {
    name: "a log whose currencies differ under FX conversion",
    fixture: fxMixed,
  },
];

describe("golden valuation fixtures", () => {
  for (const { name, fixture } of GOLDEN_FIXTURES) {
    it(`${name} matches its committed figures`, () => {
      const events = ledgerEventSchema.array().parse(fixture.events);
      const prices = priceSeriesSchema.parse(fixture.prices);
      const fx =
        "fx" in fixture && fixture.fx !== undefined
          ? fxSeriesSchema.parse(fixture.fx)
          : undefined;
      const range = parseRange(fixture.range);
      const valuation = valueSeries(events, prices, range, []);
      const gain = unrealisedGain(events, prices, [], fx);

      expect({
        series: valuation.series,
        referenceTimestamp: valuation.referenceTimestamp,
        holdingsSats: valuation.holdingsSats,
        change: valuation.change,
        comparability: valuation.comparability,
        coverage: gain.coverage,
        gain: gain.gain,
      }).toEqual(fixture.expected);

      expect(gain.referenceTimestamp).toBe(valuation.referenceTimestamp);
      expect(gain.comparability).toEqual(valuation.comparability);
      expect(referenceTime(prices, fixture.now)).toEqual(
        fixture.expectedReference,
      );
    });
  }
});
