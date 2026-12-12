import {
  type BasisCoverage,
  type ChainStateUtxo,
  type Comparability,
  type Currency,
  composePortfolio,
  deriveUnderivedSpends,
  type GainFigure,
  isAssertedReceipt,
  type LedgerEvent,
  type PortfolioInputs,
  type PortfolioSourceBreakdown,
  type PortfolioValuePoint,
  type PortfolioWarning,
  type PriceReference,
  type Realisation,
  realisedPnl,
  referenceTime,
  type Source,
  SUPPORTED_CURRENCIES,
  unrealisedGain,
  valuationCurrency,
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

const estimatedBasisOutflowWarnings = (
  sources: readonly Source[],
  events: readonly LedgerEvent[],
  pendingOutflowEventIds: readonly string[],
): PortfolioWarning[] => {
  const byId = new Map(events.map((event) => [event.id, event] as const));
  const counts = new Map<string, number>();

  for (const id of pendingOutflowEventIds) {
    const sourceId = byId.get(id)?.sourceId ?? null;

    if (sourceId === null) {
      continue;
    }

    counts.set(sourceId, (counts.get(sourceId) ?? 0) + 1);
  }

  const assertedSources = new Set(
    events.filter(isAssertedReceipt).map((event) => event.sourceId),
  );
  const pendingSources = new Set(
    events
      .filter(
        (event) =>
          event.type === "selfTransferOut" && event.pairingStatus === "pending",
      )
      .map((event) => event.sourceId),
  );

  return sources
    .filter(
      (source) =>
        source.kind === "wallet" &&
        source.status === "active" &&
        assertedSources.has(source.id) &&
        pendingSources.has(source.id),
    )
    .map((source) => ({
      id: `estimatedBasisOutflow-${source.id}`,
      kind: "estimatedBasisOutflow",
      sourceId: source.id,
      label: source.label,
      count: counts.get(source.id) ?? 0,
      sats: null,
    }));
};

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

export const requiredPriceCurrencies = (
  events: readonly LedgerEvent[],
  sources: readonly Source[],
  preference: Currency,
): Currency[] => {
  const needed = new Set<Currency>([
    valuationCurrency(events, preference).currency,
  ]);

  for (const source of sources) {
    needed.add(
      valuationCurrency(
        events.filter((event) => event.sourceId === source.id),
        preference,
      ).currency,
    );
  }

  return SUPPORTED_CURRENCIES.filter((currency) => needed.has(currency));
};

export const derivePortfolioSnapshot = (
  {
    events,
    prices,
    preference,
    seriesByCurrency,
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
  const composition = composePortfolio({
    events,
    prices,
    preference,
    seriesByCurrency,
    groups,
    sources,
  });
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
      ...estimatedBasisOutflowWarnings(
        sources,
        events,
        composition.pendingOutflowEventIds,
      ),
    ],
  };
};
