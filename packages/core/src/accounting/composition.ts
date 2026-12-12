import type {
  Currency,
  LedgerEvent,
  PortfolioSourceBreakdown,
  PortfolioWarning,
  PriceSeries,
  Source,
  SourceKind,
} from "../contract";
import type { TransferGroup } from "../ledger";
import type { Lot } from "./lots";
import { rateMinorOf, valueMinorOf } from "./money";
import { headPrice, usablePrices } from "./prices";
import { FIFO_LOT_STRATEGY } from "./strategy";
import { valuationCurrency } from "./valuation";
import {
  advanceTo,
  createLotState,
  initialMovements,
  orderLog,
  summariseLots,
} from "./walk";

export type PortfolioInputs = {
  events: readonly LedgerEvent[];
  prices: PriceSeries;
  preference: Currency;
  seriesByCurrency: Readonly<Partial<Record<Currency, PriceSeries>>>;
  groups: readonly TransferGroup[];
  sources: readonly Source[];
};

type StruckRate = {
  currency: Currency;
  rateMinor: number;
};

export type PortfolioComposition = {
  breakdown: PortfolioSourceBreakdown[];
  warnings: PortfolioWarning[];
  pendingOutflowEventIds: string[];
};

type SourceBucket = {
  kind: SourceKind;
  label: string;
  sats: number;
  unknownBasisSats: number;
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
    };

    bucket.sats += lot.satsRemaining;
    if (lot.basisMinor === null) {
      bucket.unknownBasisSats += lot.satsRemaining;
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

const toBreakdown = (
  buckets: Buckets,
  headlineRate: StruckRate,
  sourceRateOf: (sourceId: string) => StruckRate,
): PortfolioSourceBreakdown[] => {
  const rows: PortfolioSourceBreakdown[] = [];

  for (const [sourceId, bucket] of [...buckets.sources.entries()].sort(
    ([left], [right]) => byCodeUnit(left, right),
  )) {
    const sourceRate = sourceRateOf(sourceId);

    rows.push(
      row({
        kind: bucket.kind,
        sourceId,
        label: bucket.label,
        currency: sourceRate.currency,
        sats: bucket.sats,
        unknownBasisSats: bucket.unknownBasisSats,
        rateMinor: sourceRate.rateMinor,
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
        rateMinor: headlineRate.rateMinor,
      }),
    );
  }

  return rows;
};

const toWarnings = (
  unknownBasisCount: number,
  pendingOutflowCount: number,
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
    });
  }

  return warnings;
};

export const composePortfolio = ({
  events,
  prices,
  preference,
  seriesByCurrency,
  groups,
  sources,
}: PortfolioInputs): PortfolioComposition => {
  const head = headPrice(usablePrices(prices.points));
  const walk = orderLog(events, FIFO_LOT_STRATEGY, groups);
  const state = createLotState(initialMovements(walk));

  advanceTo(state, walk, 0, head?.timestamp ?? Number.POSITIVE_INFINITY);

  const lots = summariseLots(state);
  const buckets = bucketLots(lots.lots, sources);

  const struckRateOf = (currency: Currency): StruckRate | null => {
    const series =
      seriesByCurrency[currency] ??
      (currency === prices.currency ? prices : undefined);
    const seriesHead =
      series === undefined ? null : headPrice(usablePrices(series.points));

    return seriesHead === null
      ? null
      : { currency, rateMinor: rateMinorOf(seriesHead.price, currency) };
  };
  const headlineRate = struckRateOf(prices.currency);
  const sourceRates = new Map<string, StruckRate>();

  for (const sourceId of buckets.sources.keys()) {
    const currency = valuationCurrency(
      events.filter((event) => event.sourceId === sourceId),
      preference,
    ).currency;
    const sourceRate = struckRateOf(currency);

    if (sourceRate !== null) {
      sourceRates.set(sourceId, sourceRate);
    }
  }

  const sourceRateOf = (sourceId: string): StruckRate => {
    const sourceRate = sourceRates.get(sourceId);

    if (sourceRate === undefined) {
      throw new Error("a source row is struck only at a usable head rate");
    }

    return sourceRate;
  };

  return {
    breakdown:
      headlineRate === null || sourceRates.size !== buckets.sources.size
        ? []
        : toBreakdown(buckets, headlineRate, sourceRateOf),
    warnings: toWarnings(
      buckets.unknownBasisCount,
      lots.pendingOutflowEventIds.length,
    ),
    pendingOutflowEventIds: lots.pendingOutflowEventIds,
  };
};
