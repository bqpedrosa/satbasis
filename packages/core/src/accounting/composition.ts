import type {
  Currency,
  FxSeries,
  LedgerEvent,
  PortfolioSourceBreakdown,
  PortfolioWarning,
  PriceSeries,
  Source,
  SourceKind,
} from "../contract";
import type { TransferGroup } from "../ledger";
import type { ReconciliationRecord } from "../reconciliation";
import { resolveEstimatedBasis } from "./basis";
import type { Lot } from "./lots";
import { rateMinorOf, valueMinorOf } from "./money";
import { headPrice, usablePrices } from "./prices";
import {
  advanceWithVirtualOutflows,
  latestAppliedLagInstant,
  resolveStatementLagCorrections,
  type StatementLagCorrection,
  type StatementLagExclusion,
} from "./statement-lag";
import { FIFO_LOT_STRATEGY } from "./strategy";
import {
  createLotState,
  initialMovements,
  opensNullBasisLot,
  orderLog,
  summariseLots,
} from "./walk";

export type PortfolioInputs = {
  events: readonly LedgerEvent[];
  prices: PriceSeries;
  fx?: FxSeries;
  groups: readonly TransferGroup[];
  sources: readonly Source[];
  statementLag?: readonly StatementLagCorrection[];
  statementLagExclusions?: readonly StatementLagExclusion[];
  reconciliations?: readonly ReconciliationRecord[];
};

export type EstimatedBasisBySource = {
  sourceId: string | null;
  label: string | null;
  sats: number;
  basisMinor: number;
  statementPendingSats: number;
};

type StruckRate = {
  currency: Currency;
  rateMinor: number;
};

export type PortfolioComposition = {
  breakdown: PortfolioSourceBreakdown[];
  estimatedBySource: EstimatedBasisBySource[];
  warnings: PortfolioWarning[];
  pendingOutflowEventIds: string[];
};

type SourceBucket = {
  kind: SourceKind;
  label: string;
  sats: number;
  unknownBasisSats: number;
  unknownBasisOriginEventIds: string[];
};

type UnknownSourceBucket = {
  label: string | null;
  labelAcquiredAt: number | null;
  sats: number;
};

type Buckets = {
  sources: Map<string, SourceBucket>;
  unknownSources: Map<string | null, UnknownSourceBucket>;
  residualUnknownBasisSats: number;
  residualUnknownBasisCount: number;
  residualUnknownBasisOriginEventIds: string[];
  unknownBasisCount: number;
};

const byCodeUnit = (left: string, right: string): number =>
  left < right ? -1 : left > right ? 1 : 0;

const bucketLots = (
  lots: readonly Lot[],
  sources: readonly Source[],
): Buckets => {
  const stored = new Map(sources.map((source) => [source.id, source]));
  const buckets: Buckets = {
    sources: new Map(),
    unknownSources: new Map(),
    residualUnknownBasisSats: 0,
    residualUnknownBasisCount: 0,
    residualUnknownBasisOriginEventIds: [],
    unknownBasisCount: 0,
  };

  for (const lot of lots) {
    if (lot.basisMinor === null) {
      buckets.unknownBasisCount += 1;
    }

    const source = lot.sourceId === null ? undefined : stored.get(lot.sourceId);

    if (source === undefined) {
      if (lot.basisMinor === null) {
        buckets.residualUnknownBasisSats += lot.satsRemaining;
        buckets.residualUnknownBasisCount += 1;
        if (
          !buckets.residualUnknownBasisOriginEventIds.includes(
            lot.acquisitionEventId,
          )
        ) {
          buckets.residualUnknownBasisOriginEventIds.push(
            lot.acquisitionEventId,
          );
        }
        continue;
      }
      const bucket = buckets.unknownSources.get(lot.sourceId) ?? {
        label: null,
        labelAcquiredAt: null,
        sats: 0,
      };

      bucket.sats += lot.satsRemaining;

      if (
        lot.sourceLabel !== null &&
        (bucket.labelAcquiredAt === null ||
          lot.acquiredAt > bucket.labelAcquiredAt)
      ) {
        bucket.label = lot.sourceLabel;
        bucket.labelAcquiredAt = lot.acquiredAt;
      }

      buckets.unknownSources.set(lot.sourceId, bucket);
      continue;
    }

    const bucket = buckets.sources.get(source.id) ?? {
      kind: source.kind,
      label: source.label,
      sats: 0,
      unknownBasisSats: 0,
      unknownBasisOriginEventIds: [],
    };

    bucket.sats += lot.satsRemaining;
    if (lot.basisMinor === null) {
      bucket.unknownBasisSats += lot.satsRemaining;
      if (!bucket.unknownBasisOriginEventIds.includes(lot.acquisitionEventId)) {
        bucket.unknownBasisOriginEventIds.push(lot.acquisitionEventId);
      }
    }
    buckets.sources.set(source.id, bucket);
  }

  return buckets;
};

type RowFields = Omit<
  PortfolioSourceBreakdown,
  "valueMinor" | "unknownBasisValueMinor"
> & {
  rateMinor: number;
};

const row = ({
  kind,
  sourceId,
  label,
  currency,
  sats,
  unknownBasisSats,
  unknownBasisOriginEventIds,
  uncountedSats,
  observedSats,
  checkedAt,
  rateMinor,
}: RowFields): PortfolioSourceBreakdown => ({
  kind,
  sourceId,
  label,
  currency,
  sats,
  valueMinor: valueMinorOf(sats, rateMinor),
  unknownBasisSats,
  unknownBasisValueMinor: valueMinorOf(unknownBasisSats, rateMinor),
  unknownBasisOriginEventIds,
  uncountedSats,
  observedSats,
  checkedAt,
});

const unknownSourceOrder = (
  left: [string | null, UnknownSourceBucket],
  right: [string | null, UnknownSourceBucket],
): number => {
  if (left[0] === right[0]) {
    return 0;
  }

  if (left[0] === null) {
    return -1;
  }

  if (right[0] === null) {
    return 1;
  }

  return byCodeUnit(left[0], right[0]);
};

const observedOf = (
  record: ReconciliationRecord | undefined,
): Pick<PortfolioSourceBreakdown, "observedSats" | "checkedAt"> =>
  record === undefined
    ? { observedSats: null, checkedAt: null }
    : {
        observedSats:
          record.currentSats +
          record.stacks.reduce((total, stack) => total + stack.sats, 0),
        checkedAt: record.checkedAt,
      };

const toBreakdown = (
  buckets: Buckets,
  headlineRate: StruckRate,
  reconciliationsBySourceId: ReadonlyMap<string, ReconciliationRecord>,
  uncountedBySourceId: ReadonlyMap<string, number>,
): PortfolioSourceBreakdown[] => {
  const rows: PortfolioSourceBreakdown[] = [];

  for (const [sourceId, bucket] of [...buckets.sources.entries()].sort(
    ([left], [right]) => byCodeUnit(left, right),
  )) {
    rows.push(
      row({
        kind: bucket.kind,
        sourceId,
        label: bucket.label,
        currency: headlineRate.currency,
        sats: bucket.sats,
        unknownBasisSats: bucket.unknownBasisSats,
        unknownBasisOriginEventIds: bucket.unknownBasisOriginEventIds,
        uncountedSats: uncountedBySourceId.get(sourceId) ?? 0,
        ...observedOf(reconciliationsBySourceId.get(sourceId)),
        rateMinor: headlineRate.rateMinor,
      }),
    );
  }

  for (const [sourceId, bucket] of [...buckets.unknownSources.entries()].sort(
    unknownSourceOrder,
  )) {
    rows.push(
      row({
        kind: "unknownSource",
        sourceId,
        label: bucket.label,
        currency: headlineRate.currency,
        sats: bucket.sats,
        unknownBasisSats: 0,
        unknownBasisOriginEventIds: [],
        uncountedSats: 0,
        observedSats: null,
        checkedAt: null,
        rateMinor: headlineRate.rateMinor,
      }),
    );
  }

  if (buckets.residualUnknownBasisCount > 0) {
    rows.push(
      row({
        kind: "unknownBasis",
        sourceId: null,
        label: null,
        currency: headlineRate.currency,
        sats: buckets.residualUnknownBasisSats,
        unknownBasisSats: buckets.residualUnknownBasisSats,
        unknownBasisOriginEventIds: buckets.residualUnknownBasisOriginEventIds,
        uncountedSats: 0,
        observedSats: null,
        checkedAt: null,
        rateMinor: headlineRate.rateMinor,
      }),
    );
  }

  return rows;
};

const unresolvedInboundLots = (
  lots: readonly Lot[],
  events: readonly LedgerEvent[],
  groups: readonly TransferGroup[],
): { count: number; sats: number } => {
  const byId = new Map(events.map((event) => [event.id, event]));
  const unresolved = new Map<string, boolean>();
  let count = 0;
  let sats = 0;

  for (const lot of lots) {
    if (lot.basisMinor !== null) {
      continue;
    }

    const event = byId.get(lot.acquisitionEventId);

    if (event === undefined || event.type !== "selfTransferIn") {
      continue;
    }

    let isUnresolved = unresolved.get(event.id);

    if (isUnresolved === undefined) {
      isUnresolved = opensNullBasisLot(event, events, groups);
      unresolved.set(event.id, isUnresolved);
    }

    if (isUnresolved) {
      count += 1;
      sats += lot.satsRemaining;
    }
  }

  return { count, sats };
};

const toWarnings = (
  unknownBasisCount: number,
  pendingOutflowCount: number,
  unresolvedInboundCount: number,
  unresolvedInboundSats: number,
): PortfolioWarning[] => {
  const warnings: PortfolioWarning[] = [];

  if (unknownBasisCount > 0) {
    warnings.push({
      id: "unknown-basis",
      kind: "unknownBasis",
      sourceId: null,
      label: null,
      count: unknownBasisCount,
      sats: null,
      checkedAt: null,
    });
  }

  if (pendingOutflowCount > 0) {
    warnings.push({
      id: "pending-outflow",
      kind: "pendingOutflow",
      sourceId: null,
      label: null,
      count: pendingOutflowCount,
      sats: null,
      checkedAt: null,
    });
  }

  if (pendingOutflowCount > 0 && unresolvedInboundCount > 0) {
    warnings.push({
      id: "pending-double-count",
      kind: "pendingDoubleCount",
      sourceId: null,
      label: null,
      count: unresolvedInboundCount,
      sats: unresolvedInboundSats,
      checkedAt: null,
    });
  }

  return warnings;
};

const toEstimatedBySource = (
  lots: readonly Lot[],
  resolvedLots: ReturnType<typeof resolveEstimatedBasis>["lots"],
  sources: readonly Source[],
  statementPendingIds: ReadonlySet<string>,
): EstimatedBasisBySource[] => {
  const stored = new Map(sources.map((source) => [source.id, source]));
  const grouped = new Map<string | null, EstimatedBasisBySource>();

  resolvedLots.forEach((resolved, index) => {
    if (resolved.basis.kind !== "estimated") {
      return;
    }

    const lot = lots[index];

    if (lot === undefined) {
      return;
    }

    const entry = grouped.get(lot.sourceId) ?? {
      sourceId: lot.sourceId,
      label:
        lot.sourceId === null
          ? lot.sourceLabel
          : (stored.get(lot.sourceId)?.label ?? lot.sourceLabel),
      sats: 0,
      basisMinor: 0,
      statementPendingSats: 0,
    };

    entry.sats += resolved.satsRemaining;
    entry.basisMinor += resolved.basis.basisMinor;
    if (statementPendingIds.has(lot.acquisitionEventId)) {
      entry.statementPendingSats += resolved.satsRemaining;
    }
    grouped.set(lot.sourceId, entry);
  });

  return [...grouped.values()].sort((left, right) => {
    if (left.sourceId === right.sourceId) {
      return 0;
    }

    if (left.sourceId === null) {
      return 1;
    }

    if (right.sourceId === null) {
      return -1;
    }

    return byCodeUnit(left.sourceId, right.sourceId);
  });
};

export const composePortfolio = ({
  events,
  prices,
  fx,
  groups,
  sources,
  statementLag,
  statementLagExclusions,
  reconciliations,
}: PortfolioInputs): PortfolioComposition => {
  const head = headPrice(usablePrices(prices.points));
  const walk = orderLog(events, FIFO_LOT_STRATEGY, groups);
  const state = createLotState(initialMovements(walk));

  const resolvedLag = resolveStatementLagCorrections(
    events,
    groups,
    statementLag ?? [],
    statementLagExclusions ?? [],
  );
  advanceWithVirtualOutflows(
    state,
    walk,
    0,
    head === null
      ? Number.POSITIVE_INFINITY
      : Math.max(head.timestamp, latestAppliedLagInstant(resolvedLag.outflows)),
    resolvedLag.outflows,
  );

  const lots = summariseLots(state);
  const unresolvedInbound = unresolvedInboundLots(lots.lots, events, groups);
  const buckets = bucketLots(lots.lots, sources);
  const headlineRate: StruckRate | null =
    head === null
      ? null
      : {
          currency: prices.currency,
          rateMinor: rateMinorOf(head.price, prices.currency),
        };
  const currencyByEventId = new Map(
    events.map((event) => [event.id, event.settlementCurrency]),
  );
  const resolved = resolveEstimatedBasis(lots, prices, {
    fx,
    currencyByEventId,
  });

  return {
    breakdown:
      headlineRate === null
        ? []
        : toBreakdown(
            buckets,
            headlineRate,
            new Map(
              (reconciliations ?? []).map((record) => [
                record.sourceId,
                record,
              ]),
            ),
            new Map(
              resolvedLag.appliedExclusions.map((exclusion) => [
                exclusion.sourceId,
                exclusion.sats,
              ]),
            ),
          ),
    estimatedBySource: toEstimatedBySource(
      lots.lots,
      resolved.lots,
      sources,
      new Set(
        resolvedLag.outflows.flatMap(
          (outflow) => outflow.candidateAcquisitionEventIds,
        ),
      ),
    ),
    warnings: toWarnings(
      buckets.unknownBasisCount,
      lots.pendingOutflowEventIds.length,
      unresolvedInbound.count,
      unresolvedInbound.sats,
    ),
    pendingOutflowEventIds: lots.pendingOutflowEventIds,
  };
};
