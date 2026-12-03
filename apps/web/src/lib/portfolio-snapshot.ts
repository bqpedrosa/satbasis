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
  type Realisation,
  realisedPnl,
  referenceTime,
  type Source,
  unrealisedGain,
  valueSeries,
} from "@zk-sats/core";
import type { WalletUnlinkedOutputs } from "./unlinked-outputs";
import type { WalletShortWalk } from "./wallet-summary";

export type PortfolioSnapshotInputs = PortfolioInputs & {
  chainState: readonly ChainStateUtxo[];
  unlinkedOutputs: readonly WalletUnlinkedOutputs[];
  shortWalks?: readonly WalletShortWalk[];
};

export type DerivedPortfolioSnapshot = {
  currency: Currency;
  sats: number | null;
  costBasisMinor: number | null;
  points: PortfolioValuePoint[];
  reference: PriceReference | null;
  gain: GainFigure | null;
  realised: readonly Realisation[];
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
      sats: null,
    }));

const walletUnlinkedOutputWarnings = (
  entries: readonly WalletUnlinkedOutputs[],
): PortfolioWarning[] =>
  entries.map((entry) => ({
    id: `wallet-unlinked-${entry.sourceId}`,
    kind: "walletUnlinkedOutput",
    sourceId: entry.sourceId,
    label: entry.label,
    count: entry.count,
    sats: entry.sats,
  }));

const shortWalkWarnings = (
  entries: readonly WalletShortWalk[],
): PortfolioWarning[] =>
  entries.length === 0
    ? []
    : [
        {
          id: "wallet-short-walk",
          kind: "walletShortWalk",
          sourceId: null,
          label: null,
          count: entries.length,
          sats: null,
        },
      ];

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
          sats: null,
        },
      ];
};

export const derivePortfolioSnapshot = (
  {
    events,
    prices,
    groups,
    sources,
    chainState,
    unlinkedOutputs,
    shortWalks,
  }: PortfolioSnapshotInputs,
  now: number,
): DerivedPortfolioSnapshot => {
  const valuation = valueSeries(events, prices, "ALL", groups);
  const result = unrealisedGain(events, prices, groups);
  const realised = realisedPnl(events, prices, groups);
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
    realised,
    coverage: result.coverage,
    comparability: result.comparability,
    breakdown: composition.breakdown,
    warnings: [
      ...composition.warnings,
      ...sourceFailureWarnings(sources),
      ...underivedSpendWarnings(chainState),
      ...walletUnlinkedOutputWarnings(unlinkedOutputs),
      ...shortWalkWarnings(shortWalks ?? []),
    ],
  };
};
