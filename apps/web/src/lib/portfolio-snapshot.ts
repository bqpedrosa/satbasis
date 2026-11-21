import {
  type BasisCoverage,
  type ChainStateUtxo,
  type Comparability,
  type Currency,
  composePortfolio,
  deriveUnderivedSpends,
  type GainFigure,
  type PortfolioInputs,
  type PortfolioSourceBreakdown,
  type PortfolioValuePoint,
  type PortfolioWarning,
  type PriceReference,
  referenceTime,
  type Source,
  unrealisedGain,
  valueSeries,
} from "@zk-sats/core";

export type PortfolioSnapshotInputs = PortfolioInputs & {
  chainState: readonly ChainStateUtxo[];
};

export type DerivedPortfolioSnapshot = {
  currency: Currency;
  sats: number | null;
  costBasisMinor: number | null;
  points: PortfolioValuePoint[];
  reference: PriceReference | null;
  gain: GainFigure | null;
  coverage: BasisCoverage;
  comparability: Comparability;
  breakdown: PortfolioSourceBreakdown[];
  warnings: PortfolioWarning[];
};

const sourceFailureWarnings = (
  sources: readonly Source[],
): PortfolioWarning[] =>
  sources
    .filter((source) => source.status === "error")
    .map((source) => ({
      id: `sync-error-${source.id}`,
      kind: "syncError",
      sourceId: source.id,
      label: source.label,
      count: null,
    }));

const underivedSpendWarnings = (
  chainState: readonly ChainStateUtxo[],
): PortfolioWarning[] => {
  const entries = deriveUnderivedSpends(chainState);

  return entries.length === 0
    ? []
    : [
        {
          id: "underived-spend",
          kind: "underivedSpend",
          sourceId: null,
          label: null,
          count: entries.length,
        },
      ];
};

export const derivePortfolioSnapshot = (
  { events, prices, groups, sources, chainState }: PortfolioSnapshotInputs,
  now: number,
): DerivedPortfolioSnapshot => {
  const valuation = valueSeries(events, prices, "ALL", groups);
  const result = unrealisedGain(events, prices, groups);
  const composition = composePortfolio({ events, prices, groups, sources });
  const reference =
    valuation.referenceTimestamp === null ? null : referenceTime(prices, now);

  return {
    currency: valuation.series.currency,
    sats: valuation.holdingsSats,
    costBasisMinor: result.gain?.costBasisMinor ?? null,
    points: valuation.series.points,
    reference,
    gain: result.gain,
    coverage: result.coverage,
    comparability: result.comparability,
    breakdown: composition.breakdown,
    warnings: [
      ...composition.warnings,
      ...sourceFailureWarnings(sources),
      ...underivedSpendWarnings(chainState),
    ],
  };
};
