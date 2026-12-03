import type { LedgerEvent, PricePoint, PriceSeries } from "../contract";
import type { TransferGroup } from "../ledger";
import { type BasisCoverage, emptyCoverage } from "./basis";
import { rateMinorOf, valueMinorOf } from "./money";
import { priceAtOrBefore, usablePrices } from "./prices";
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

type DrawnBasis =
  | { kind: "known"; basisMinor: number }
  | { kind: "estimated"; basisMinor: number }
  | { kind: "unknown" };

type ResolvedSlice = {
  basis: DrawnBasis;
  currency: string | null;
};

const byCodeUnit = (left: string, right: string): number =>
  left < right ? -1 : left > right ? 1 : 0;

const resolveSlice = (
  slice: LotConsumptionSlice,
  acquisitionCurrency: string | null,
  points: readonly PricePoint[],
  prices: PriceSeries,
): ResolvedSlice => {
  if (slice.basis !== null) {
    return {
      basis: {
        kind: slice.basisProvenance === "estimated" ? "estimated" : "known",
        basisMinor: slice.basis,
      },
      currency: acquisitionCurrency,
    };
  }

  const point = priceAtOrBefore(points, slice.acquiredAt);

  if (point === null) {
    return { basis: { kind: "unknown" }, currency: null };
  }

  return {
    basis: {
      kind: "estimated",
      basisMinor: valueMinorOf(
        slice.sats,
        rateMinorOf(point.price, prices.currency),
      ),
    },
    currency: prices.currency,
  };
};

const toRealisation = (
  record: LotConsumption,
  event: LedgerEvent,
  byId: ReadonlyMap<string, LedgerEvent>,
  points: readonly PricePoint[],
  prices: PriceSeries,
): Realisation => {
  const coverage = emptyCoverage();
  const currencies = new Set<string>();
  const proceedsMinor = event.type === "disposal" ? event.amountMinor : null;

  if (proceedsMinor !== null) {
    currencies.add(event.settlementCurrency);
  }

  for (const slice of record.slices) {
    const acquisition = byId.get(slice.acquisitionEventId);
    const resolved = resolveSlice(
      slice,
      acquisition?.settlementCurrency ?? null,
      points,
      prices,
    );

    if (resolved.currency !== null) {
      currencies.add(resolved.currency);
    }

    if (resolved.basis.kind === "known") {
      coverage.knownSats += slice.sats;
      coverage.knownBasisMinor += resolved.basis.basisMinor;
    } else if (resolved.basis.kind === "estimated") {
      coverage.estimatedSats += slice.sats;
      coverage.estimatedBasisMinor += resolved.basis.basisMinor;
    } else {
      coverage.unknownSats += slice.sats;
    }
  }

  const basisMinor = coverage.knownBasisMinor + coverage.estimatedBasisMinor;
  const currenciesPresent = [...currencies].sort(byCodeUnit);
  const gainMinor =
    proceedsMinor === null || currenciesPresent.length > 1
      ? null
      : proceedsMinor - basisMinor;

  return {
    eventId: record.eventId,
    occurredAt: event.occurredAt,
    sats: record.sats,
    unbackedSats: record.unbackedSats,
    proceedsMinor,
    currency: event.settlementCurrency,
    basisMinor,
    coverage,
    currenciesPresent,
    gainMinor,
  };
};

export const realisedPnl = (
  events: readonly LedgerEvent[],
  prices: PriceSeries,
  groups: readonly TransferGroup[],
): Realisation[] => {
  const walk = orderLog(events, FIFO_LOT_STRATEGY, groups);
  const state = createLotState(initialMovements(walk));
  const points = usablePrices(prices.points);

  advanceTo(state, walk, 0, Number.POSITIVE_INFINITY);

  const rows: Realisation[] = [];

  for (const record of state.consumptions) {
    const event = walk.byId.get(record.eventId);

    if (event !== undefined) {
      rows.push(toRealisation(record, event, walk.byId, points, prices));
    }
  }

  return rows;
};
