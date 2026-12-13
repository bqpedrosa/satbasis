import type { FxPoint, FxSeries, LedgerEvent, PriceSeries } from "../contract";
import type { TransferGroup } from "../ledger";
import { type BasisCoverage, resolveEstimatedBasis } from "./basis";
import { fxFactorForRate, fxPointAtOrBefore, usableFxPoints } from "./fx";
import type { Lot, Lots } from "./lots";
import { convertMinorByFx } from "./money";
import { FIFO_LOT_STRATEGY } from "./strategy";
import {
  advanceTo,
  createLotState,
  initialMovements,
  type LotConsumption,
  type LotConsumptionSlice,
  orderLog,
} from "./walk";

export type Realisation = {
  eventId: string;
  occurredAt: number;
  sats: number;
  unbackedSats: number;
  proceedsMinor: number | null;
  currency: string;
  basisMinor: number;
  coverage: BasisCoverage;
  currenciesPresent: string[];
  gainMinor: number | null;
};

const byCodeUnit = (left: string, right: string): number =>
  left < right ? -1 : left > right ? 1 : 0;

const sliceLot = (slice: LotConsumptionSlice): Lot => ({
  acquisitionEventId: slice.acquisitionEventId,
  acquiredAt: slice.acquiredAt,
  sourceId: null,
  sourceLabel: null,
  sats: slice.sats,
  satsRemaining: slice.sats,
  basisMinor: slice.basis,
  basisProvenance: slice.basisProvenance,
});

const sliceLots = (record: LotConsumption): Lots => ({
  lots: record.slices.map(sliceLot),
  totalBasisMinor: 0,
  unknownBasisSats: 0,
  pendingOutflowSats: 0,
  pendingOutflowEventIds: [],
  brokenPairEventIds: [],
  unbackedSats: record.unbackedSats,
  movements: [],
});

type ProceedsReading = {
  proceedsMinor: number | null;
  converted: boolean;
};

const proceedsReading = (
  event: LedgerEvent,
  prices: PriceSeries,
  fx: FxSeries | undefined,
  fxPoints: readonly FxPoint[],
): ProceedsReading => {
  if (event.type !== "disposal") {
    return { proceedsMinor: null, converted: false };
  }

  const recorded = event.amountMinor;

  if (recorded === 0 || event.settlementCurrency === prices.currency) {
    return { proceedsMinor: recorded, converted: true };
  }

  if (fx === undefined) {
    return { proceedsMinor: recorded, converted: false };
  }

  const point = fxPointAtOrBefore(fxPoints, event.occurredAt);
  const factor =
    point === null
      ? null
      : fxFactorForRate(
          point.rate,
          fx,
          event.settlementCurrency,
          prices.currency,
        );

  if (factor === null) {
    return { proceedsMinor: recorded, converted: false };
  }

  return {
    proceedsMinor: convertMinorByFx(
      recorded,
      factor.numerator,
      factor.denominator,
    ),
    converted: true,
  };
};

const toRealisation = (
  record: LotConsumption,
  event: LedgerEvent,
  currencyByEventId: ReadonlyMap<string, string>,
  prices: PriceSeries,
  fx: FxSeries | undefined,
  fxPoints: readonly FxPoint[],
): Realisation => {
  const currencies = new Set<string>();
  const proceeds = proceedsReading(event, prices, fx, fxPoints);
  const { coverage, lots } = resolveEstimatedBasis(sliceLots(record), prices, {
    fx,
    currencyByEventId,
  });

  if (proceeds.proceedsMinor !== null) {
    currencies.add(event.settlementCurrency);
  }

  for (const lot of lots) {
    if (lot.basis.kind === "estimated") {
      currencies.add(prices.currency);
    } else if (lot.recordedCurrency !== null) {
      currencies.add(lot.recordedCurrency);
    }
  }

  const basisMinor = coverage.knownBasisMinor + coverage.estimatedBasisMinor;

  return {
    eventId: record.eventId,
    occurredAt: event.occurredAt,
    sats: record.sats,
    unbackedSats: record.unbackedSats,
    proceedsMinor: proceeds.proceedsMinor,
    currency: prices.currency,
    basisMinor,
    coverage,
    currenciesPresent: [...currencies].sort(byCodeUnit),
    gainMinor:
      proceeds.proceedsMinor === null || !proceeds.converted
        ? null
        : proceeds.proceedsMinor - basisMinor,
  };
};

export const realisedPnl = (
  events: readonly LedgerEvent[],
  prices: PriceSeries,
  groups: readonly TransferGroup[],
  fx?: FxSeries,
): Realisation[] => {
  const walk = orderLog(events, FIFO_LOT_STRATEGY, groups);
  const state = createLotState(initialMovements(walk));
  const currencyByEventId = new Map(
    events.map((event) => [event.id, event.settlementCurrency] as const),
  );
  const fxPoints = fx === undefined ? [] : usableFxPoints(fx.points);

  advanceTo(state, walk, 0, Number.POSITIVE_INFINITY);

  const rows: Realisation[] = [];

  for (const record of state.consumptions) {
    const event = walk.byId.get(record.eventId);

    if (event !== undefined) {
      rows.push(
        toRealisation(record, event, currencyByEventId, prices, fx, fxPoints),
      );
    }
  }

  return rows;
};
