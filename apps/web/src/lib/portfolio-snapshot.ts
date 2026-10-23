import {
  type BasisCoverage,
  type Comparability,
  type Currency,
  type GainFigure,
  type LedgerEvent,
  type PortfolioSourceBreakdown,
  type PortfolioValuePoint,
  type PortfolioWarning,
  type PriceSeries,
  unrealisedGain,
  valueSeries,
} from "@zk-sats/core";

export type DerivedPortfolioSnapshot = {
  currency: Currency;
  sats: number | null;
  costBasisMinor: number | null;
  points: PortfolioValuePoint[];
  gain: GainFigure | null;
  coverage: BasisCoverage;
  comparability: Comparability;
  breakdown: PortfolioSourceBreakdown[];
  warnings: PortfolioWarning[];
};

export const derivePortfolioSnapshot = (
  events: readonly LedgerEvent[],
  prices: PriceSeries,
): DerivedPortfolioSnapshot => {
  const valuation = valueSeries(events, prices, "ALL");
  const result = unrealisedGain(events, prices);

  return {
    currency: valuation.series.currency,
    sats: valuation.holdingsSats,
    costBasisMinor: result.gain?.costBasisMinor ?? null,
    points: valuation.series.points,
    gain: result.gain,
    coverage: result.coverage,
    comparability: result.comparability,
    breakdown: [],
    warnings: [],
  };
};
