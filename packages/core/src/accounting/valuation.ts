import {
  type Currency,
  type FxSeries,
  type LedgerEvent,
  type PortfolioValuePoint,
  type PortfolioValueSeries,
  type PriceSeries,
  SUPPORTED_CURRENCIES,
} from "../contract";
import type { TransferGroup } from "../ledger";
import { computeValueChange } from "../portfolio";
import { type Change, filterByRange, type RangeValue } from "../range";
import { type BasisCoverage, resolveEstimatedBasis } from "./basis";
import { fxFactorForRate, headFxPoint, usableFxPoints } from "./fx";
import type { Lots } from "./lots";
import { convertMinorByFx, rateMinorOf, valueMinorOf } from "./money";
import { headPrice, usablePrices } from "./prices";
import type {
  StatementLagCorrection,
  StatementLagExclusion,
} from "./statement-lag";
import {
  advanceWithVirtualOutflows,
  latestAppliedLagInstant,
  resolveStatementLagCorrections,
} from "./statement-lag";
import { FIFO_LOT_STRATEGY } from "./strategy";
import {
  createLotState,
  holdingsSats,
  initialMovements,
  orderLog,
  summariseLots,
} from "./walk";

export type ValuationCurrency =
  | { kind: "ledger"; currency: Currency }
  | { kind: "preference"; currency: Currency };

export type Comparability =
  | { kind: "comparable" }
  | {
      kind: "notComparable";
      displayCurrency: Currency;
      currenciesPresent: string[];
    };

export type PortfolioValuation = {
  series: PortfolioValueSeries;
  referenceTimestamp: number | null;
  holdingsSats: number | null;
  change: Change | null;
  comparability: Comparability;
};

export type GainFigure = {
  valueMinor: number;
  costBasisMinor: number;
  estimatedBasisMinor: number;
  gainMinor: number;
  percent: number;
  btcComponentMinor: number;
  fxImpactMinor: number;
};

export type UnrealisedGain = {
  referenceTimestamp: number | null;
  comparability: Comparability;
  coverage: BasisCoverage;
  gain: GainFigure | null;
};

const byCodeUnit = (left: string, right: string): number =>
  left < right ? -1 : left > right ? 1 : 0;

const currenciesIn = (events: readonly LedgerEvent[]): string[] =>
  [...new Set(events.map((event) => event.settlementCurrency))].sort(
    byCodeUnit,
  );

const compareCurrencies = (
  events: readonly LedgerEvent[],
  displayCurrency: Currency,
): Comparability => {
  const currenciesPresent = currenciesIn(events);

  return currenciesPresent.every((currency) => currency === displayCurrency)
    ? { kind: "comparable" }
    : { kind: "notComparable", displayCurrency, currenciesPresent };
};

export const valuationCurrency = (
  events: readonly LedgerEvent[],
  preference: Currency,
): ValuationCurrency => {
  const currenciesPresent = currenciesIn(events);
  const [only] = currenciesPresent;

  if (currenciesPresent.length !== 1) {
    return { kind: "preference", currency: preference };
  }

  const supported = SUPPORTED_CURRENCIES.find(
    (candidate): candidate is Currency => candidate === only,
  );

  return supported === undefined
    ? { kind: "preference", currency: preference }
    : { kind: "ledger", currency: supported };
};

export const rangeChange = (
  series: PortfolioValueSeries,
  range: RangeValue,
): Change | null => {
  const head = series.points.at(-1)?.timestamp;

  if (head === undefined) {
    return null;
  }

  return computeValueChange(filterByRange(series.points, range, head));
};

export const valueSeries = (
  events: readonly LedgerEvent[],
  prices: PriceSeries,
  range: RangeValue,
  groups: readonly TransferGroup[],
  statementLag?: readonly StatementLagCorrection[],
  statementLagExclusions?: readonly StatementLagExclusion[],
): PortfolioValuation => {
  const comparability = compareCurrencies(events, prices.currency);
  const points = usablePrices(prices.points);
  const head = headPrice(points);
  const walk = orderLog(events, FIFO_LOT_STRATEGY, groups);
  const firstEvent = walk.ordered[0];

  if (head === null || firstEvent === undefined) {
    return {
      series: { currency: prices.currency, points: [] },
      referenceTimestamp: null,
      holdingsSats: null,
      change: null,
      comparability,
    };
  }

  const state = createLotState(initialMovements(walk));
  const virtualOutflows = resolveStatementLagCorrections(
    events,
    groups,
    statementLag ?? [],
    statementLagExclusions ?? [],
  ).outflows;
  const window = filterByRange(points, range, head.timestamp).filter(
    (point) => point.timestamp >= firstEvent.occurredAt,
  );
  const valuePoints: PortfolioValuePoint[] = [];
  let index = 0;

  for (const point of window) {
    index = advanceWithVirtualOutflows(
      state,
      walk,
      index,
      point.timestamp,
      virtualOutflows,
    );
    valuePoints.push({
      timestamp: point.timestamp,
      valueMinor: valueMinorOf(
        holdingsSats(state),
        rateMinorOf(point.price, prices.currency),
      ),
    });
  }

  advanceWithVirtualOutflows(
    state,
    walk,
    index,
    Math.max(head.timestamp, latestAppliedLagInstant(virtualOutflows)),
    virtualOutflows,
  );

  const series: PortfolioValueSeries = {
    currency: prices.currency,
    points: valuePoints,
  };

  return {
    series,
    referenceTimestamp: head.timestamp,
    holdingsSats: holdingsSats(state),
    change: rangeChange(series, range),
    comparability,
  };
};

export const unrealisedGain = (
  events: readonly LedgerEvent[],
  prices: PriceSeries,
  groups: readonly TransferGroup[],
  fx?: FxSeries,
  statementLag?: readonly StatementLagCorrection[],
  statementLagExclusions?: readonly StatementLagExclusion[],
): UnrealisedGain => {
  const comparability = compareCurrencies(events, prices.currency);
  const head = headPrice(usablePrices(prices.points));
  const walk = orderLog(events, FIFO_LOT_STRATEGY, groups);
  const state = createLotState(initialMovements(walk));

  const virtualOutflows = resolveStatementLagCorrections(
    events,
    groups,
    statementLag ?? [],
    statementLagExclusions ?? [],
  ).outflows;
  advanceWithVirtualOutflows(
    state,
    walk,
    0,
    head === null
      ? Number.POSITIVE_INFINITY
      : Math.max(head.timestamp, latestAppliedLagInstant(virtualOutflows)),
    virtualOutflows,
  );

  const lots: Lots = summariseLots(state);
  const currencyByEventId = new Map(
    events.map((event) => [event.id, event.settlementCurrency]),
  );
  const { coverage, lots: resolvedLots } = resolveEstimatedBasis(lots, prices, {
    fx,
    currencyByEventId,
  });
  const costBasisMinor =
    coverage.knownBasisMinor + coverage.estimatedBasisMinor;
  const valueMinor =
    head === null
      ? null
      : valueMinorOf(
          holdingsSats(state),
          rateMinorOf(head.price, prices.currency),
        );

  let gain: GainFigure | null = null;

  if (valueMinor !== null && head !== null) {
    const headRateMinor = rateMinorOf(head.price, prices.currency);
    const currentFxPoint =
      fx === undefined ? null : headFxPoint(usableFxPoints(fx.points));
    let btcComponentMinor = 0;

    for (const lot of resolvedLots) {
      if (lot.basis.kind === "unknown") {
        continue;
      }

      const valueShareMinor = valueMinorOf(lot.satsRemaining, headRateMinor);

      if (
        lot.basis.kind !== "known" ||
        lot.recordedCurrency === null ||
        lot.recordedCurrency === prices.currency ||
        lot.recordedBasisMinor === null ||
        fx === undefined ||
        currentFxPoint === null
      ) {
        btcComponentMinor += valueShareMinor - lot.basis.basisMinor;
        continue;
      }

      const factor = fxFactorForRate(
        currentFxPoint.rate,
        fx,
        lot.recordedCurrency,
        prices.currency,
      );

      if (factor === null) {
        btcComponentMinor += valueShareMinor - lot.basis.basisMinor;
        continue;
      }

      const recordedCurrency = SUPPORTED_CURRENCIES.find(
        (candidate): candidate is Currency =>
          candidate === lot.recordedCurrency,
      );

      if (recordedCurrency === undefined) {
        btcComponentMinor += valueShareMinor - lot.basis.basisMinor;
        continue;
      }

      const priceInRecordedCurrency =
        (head.price * factor.denominator) / factor.numerator;
      const localValueMinor = valueMinorOf(
        lot.satsRemaining,
        rateMinorOf(priceInRecordedCurrency, recordedCurrency),
      );
      const localGainMinor = localValueMinor - lot.recordedBasisMinor;

      btcComponentMinor += convertMinorByFx(
        localGainMinor,
        factor.numerator,
        factor.denominator,
      );
    }

    const gainMinor = valueMinor - costBasisMinor;

    gain = {
      valueMinor,
      costBasisMinor,
      estimatedBasisMinor: coverage.estimatedBasisMinor,
      gainMinor,
      percent: costBasisMinor === 0 ? 0 : gainMinor / costBasisMinor,
      btcComponentMinor,
      fxImpactMinor: gainMinor - btcComponentMinor,
    };
  }

  return {
    referenceTimestamp: head?.timestamp ?? null,
    comparability,
    coverage,
    gain,
  };
};
