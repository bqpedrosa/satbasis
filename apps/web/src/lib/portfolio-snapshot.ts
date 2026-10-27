import {
  type BasisCoverage,
  type Comparability,
  type Currency,
  composePortfolio,
  type GainFigure,
  type PortfolioInputs,
  type PortfolioSourceBreakdown,
  type PortfolioValuePoint,
  type PortfolioWarning,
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

export const derivePortfolioSnapshot = ({
  events,
  prices,
  groups,
  sources,
}: PortfolioInputs): DerivedPortfolioSnapshot => {
  const valuation = valueSeries(events, prices, "ALL", groups);
  const result = unrealisedGain(events, prices, groups);
  const composition = composePortfolio({ events, prices, groups, sources });

  return {
    currency: valuation.series.currency,
    sats: valuation.holdingsSats,
    costBasisMinor: result.gain?.costBasisMinor ?? null,
    points: valuation.series.points,
    gain: result.gain,
    coverage: result.coverage,
    comparability: result.comparability,
    breakdown: composition.breakdown,
    warnings: composition.warnings,
  };
};
