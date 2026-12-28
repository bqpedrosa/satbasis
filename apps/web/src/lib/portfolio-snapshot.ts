import {
  type BasisCoverage,
  type ChainStateUtxo,
  type Comparability,
  type Currency,
  composePortfolio,
  computeLots,
  deriveUnderivedSpends,
  type EstimatedBasisBySource,
  FIFO_LOT_STRATEGY,
  type GainFigure,
  isAssertedReceipt,
  type LedgerEvent,
  matchStatementLag,
  type PortfolioInputs,
  type PortfolioSourceBreakdown,
  type PortfolioValuePoint,
  type PortfolioWarning,
  type PriceReference,
  type Realisation,
  type ReconciliationRecord,
  realisedPnl,
  referenceTime,
  resolveStatementLagCorrections,
  type Source,
  type StatementLagCorrection,
  type StatementLagExclusion,
  type StatementRecord,
  statementLagDormancyCause,
  unrealisedGain,
  valueSeries,
} from "@satbasis/core";
import type { WalletUnlinkedOutputs } from "./unlinked-outputs";
import type { WalletShortWalk } from "./wallet-summary";

export type PortfolioSnapshotInputs = Omit<
  PortfolioInputs,
  "statementLag" | "statementLagExclusions"
> & {
  chainState: readonly ChainStateUtxo[];
  unlinkedOutputs: readonly WalletUnlinkedOutputs[];
  shortWalks?: readonly WalletShortWalk[];
  reconciliations?: readonly ReconciliationRecord[];
  statements?: readonly StatementRecord[];
};

export type DerivedPortfolioSnapshot = {
  currency: Currency;
  sats: number | null;
  totalValueMinor: number | null;
  costBasisMinor: number | null;
  points: PortfolioValuePoint[];
  reference: PriceReference | null;
  gain: GainFigure | null;
  realised: readonly Realisation[];
  coverage: BasisCoverage;
  estimatedBySource: EstimatedBasisBySource[];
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
      checkedAt: null,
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
    checkedAt: null,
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
          checkedAt: null,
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
      checkedAt: null,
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
          checkedAt: null,
        },
      ];
};

type StatementLagReading = {
  corrections: StatementLagCorrection[];
  exclusions: StatementLagExclusion[];
  warnings: PortfolioWarning[];
};

const statementLagReading = (
  events: readonly LedgerEvent[],
  groups: PortfolioSnapshotInputs["groups"],
  sources: readonly Source[],
  reconciliations: readonly ReconciliationRecord[],
  statements: readonly StatementRecord[],
): StatementLagReading => {
  const recordsBySource = new Map(
    reconciliations.map((record) => [record.sourceId, record] as const),
  );
  const statementsBySource = new Map<string, StatementRecord[]>();

  for (const statement of statements) {
    const owned = statementsBySource.get(statement.sourceId) ?? [];
    owned.push(statement);
    statementsBySource.set(statement.sourceId, owned);
  }

  const walletSourceIds = sources
    .filter((source) => source.kind === "wallet")
    .map((source) => source.id);
  const walletSourceIdSet = new Set(walletSourceIds);
  const lots = computeLots(events, FIFO_LOT_STRATEGY, groups).lots;
  const staleWarnings: PortfolioWarning[] = [];
  const unreconciledWarnings: PortfolioWarning[] = [];

  for (const source of sources) {
    if (source.kind === "wallet" || source.kind === "manual") {
      continue;
    }

    if (recordsBySource.has(source.id)) {
      continue;
    }

    const owned = statementsBySource.get(source.id) ?? [];
    const periodEnds = owned
      .map((statement) => statement.period?.to ?? null)
      .filter((end): end is number => end !== null);

    if (periodEnds.length === 0) {
      continue;
    }

    const latestPeriodEnd = Math.max(...periodEnds);
    const candidates = lots.filter(
      (lot) =>
        lot.basisMinor === null &&
        lot.sourceId !== null &&
        walletSourceIdSet.has(lot.sourceId) &&
        lot.acquiredAt > latestPeriodEnd &&
        lot.satsRemaining > 0,
    );

    if (candidates.length === 0) {
      continue;
    }

    unreconciledWarnings.push({
      id: `statement-lag-unreconciled-${source.id}`,
      kind: "statementLagUnreconciled",
      sourceId: source.id,
      label: source.label,
      count: null,
      sats: candidates.reduce((total, lot) => total + lot.satsRemaining, 0),
      checkedAt: null,
    });
  }
  const labelled: {
    source: Source;
    checkedAt: number;
    differenceSats: number;
    matchSats: number | null;
    correction: StatementLagCorrection | null;
    ledgerSats: number;
  }[] = [];

  for (const source of sources) {
    if (source.kind === "wallet" || source.kind === "manual") {
      continue;
    }

    const record = recordsBySource.get(source.id);

    if (record === undefined) {
      continue;
    }

    const observedSats =
      record.currentSats +
      record.stacks.reduce((total, stack) => total + stack.sats, 0);
    const differenceSats = record.ledgerSats - observedSats;

    if (differenceSats <= 0) {
      continue;
    }

    const owned = statementsBySource.get(source.id) ?? [];
    const periodEnds = owned
      .map((statement) => statement.period?.to ?? null)
      .filter((end): end is number => end !== null);
    const latestPeriodEnd =
      periodEnds.length === 0 ? null : Math.max(...periodEnds);
    const dormancy = {
      sourceId: source.id,
      checkedAt: record.checkedAt,
      ledgerSats: record.ledgerSats,
    };

    const cause = statementLagDormancyCause(events, groups, dormancy);

    if (cause !== null) {
      staleWarnings.push({
        id: `statement-lag-stale-${source.id}`,
        kind: "statementLagStale",
        sourceId: source.id,
        label: source.label,
        count: null,
        sats: null,
        checkedAt: record.checkedAt,
      });
      continue;
    }

    const match =
      latestPeriodEnd === null
        ? null
        : matchStatementLag({
            lots,
            differenceSats,
            latestPeriodEnd,
            checkedAt: record.checkedAt,
            walletSourceIds,
          });
    const correction = match === null ? null : { match, ...dormancy };

    labelled.push({
      source,
      checkedAt: record.checkedAt,
      differenceSats,
      matchSats: match?.explainedSats ?? null,
      correction,
      ledgerSats: record.ledgerSats,
    });
  }

  const corrections = labelled.flatMap((entry) =>
    entry.correction === null ? [] : [entry.correction],
  );
  const appliedIds = new Set(
    resolveStatementLagCorrections(events, groups, corrections).applied.map(
      (correction) => correction.sourceId,
    ),
  );
  const exclusions = labelled
    .filter((entry) => !appliedIds.has(entry.source.id))
    .map((entry) => ({
      sourceId: entry.source.id,
      sats: entry.differenceSats,
      checkedAt: entry.checkedAt,
      ledgerSats: entry.ledgerSats,
    }));
  const warnings = labelled.map((entry) =>
    entry.correction !== null && appliedIds.has(entry.source.id)
      ? {
          id: `statement-lag-${entry.source.id}`,
          kind: "statementLag" as const,
          sourceId: entry.source.id,
          label: entry.source.label,
          count: null,
          sats: entry.matchSats,
          checkedAt: entry.checkedAt,
        }
      : {
          id: `statement-lag-${entry.source.id}`,
          kind: "statementLagUnexplained" as const,
          sourceId: entry.source.id,
          label: entry.source.label,
          count: null,
          sats: entry.differenceSats,
          checkedAt: entry.checkedAt,
        },
  );

  return {
    corrections,
    exclusions,
    warnings: [...warnings, ...staleWarnings, ...unreconciledWarnings],
  };
};

export const derivePortfolioSnapshot = (
  {
    events,
    prices,
    fx,
    groups,
    sources,
    reconciliations,
    chainState,
    unlinkedOutputs,
    shortWalks,
    statements,
  }: PortfolioSnapshotInputs,
  now: number,
): DerivedPortfolioSnapshot => {
  const lag = statementLagReading(
    events,
    groups,
    sources,
    reconciliations ?? [],
    statements ?? [],
  );
  const valuation = valueSeries(
    events,
    prices,
    "ALL",
    groups,
    lag.corrections,
    lag.exclusions,
  );
  const result = unrealisedGain(
    events,
    prices,
    groups,
    fx,
    lag.corrections,
    lag.exclusions,
  );
  const realised = realisedPnl(events, prices, groups, fx);
  const composition = composePortfolio({
    events,
    prices,
    fx,
    groups,
    sources,
    statementLag: lag.corrections,
    statementLagExclusions: lag.exclusions,
    reconciliations,
  });
  const reference =
    valuation.referenceTimestamp === null ? null : referenceTime(prices, now);

  return {
    currency: valuation.series.currency,
    sats: valuation.holdingsSats,
    totalValueMinor:
      valuation.holdingsSats === null || valuation.series.points.length === 0
        ? null
        : (result.gain?.valueMinor ?? null),
    costBasisMinor: result.gain?.costBasisMinor ?? null,
    points: valuation.series.points,
    reference,
    gain: result.gain,
    realised,
    coverage: result.coverage,
    estimatedBySource: composition.estimatedBySource,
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
      ...lag.warnings,
    ],
  };
};
