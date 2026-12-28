import type { LedgerEvent, PriceSeries } from "../contract";
import type { TransferGroup } from "../ledger";
import type { CarriedBasisSlice, CarriedCandidateBasis } from "./basis";
import { computeLots } from "./compute-lots";
import { allocateBasis, drawLots, openLotsOnly } from "./consume";
import type { Lot, Lots } from "./lots";
import { headPrice, usablePrices } from "./prices";
import { FIFO_LOT_STRATEGY } from "./strategy";
import {
  advanceTo,
  createLotState,
  initialMovements,
  type LogWalk,
  type LotState,
  orderLog,
  sliceOf,
  summariseLots,
  type VirtualOutflow,
  type VirtualOutflowDraw,
} from "./walk";

export type StatementLagInputs = {
  lots: readonly Lot[];
  differenceSats: number;
  latestPeriodEnd: number | null;
  checkedAt: number;
  walletSourceIds: readonly string[];
};

export type StatementLagMatch = {
  explainedSats: number;
  candidateLots: Lot[];
};

export type StatementLagCorrection = {
  match: StatementLagMatch;
  sourceId: string;
  checkedAt: number;
  ledgerSats: number;
};

export type StatementLagExclusion = {
  sourceId: string;
  sats: number;
  checkedAt: number;
  ledgerSats: number;
};

export type StatementLagDormancyInputs = {
  sourceId: string;
  checkedAt: number;
  ledgerSats: number;
};

export type StatementLagDormancyCause = "ledgerMismatch";

export const statementLagDormancyCause = (
  events: readonly LedgerEvent[],
  groups: readonly TransferGroup[],
  correction: StatementLagDormancyInputs,
): StatementLagDormancyCause | null => {
  const currentSats = computeLots(events, FIFO_LOT_STRATEGY, groups)
    .lots.filter(
      (lot) => lot.sourceId === correction.sourceId && lot.satsRemaining > 0,
    )
    .reduce((sum, lot) => sum + lot.satsRemaining, 0);

  return currentSats !== correction.ledgerSats ? "ledgerMismatch" : null;
};

export const isDormantStatementLagCorrection = (
  events: readonly LedgerEvent[],
  groups: readonly TransferGroup[],
  correction: StatementLagDormancyInputs,
): boolean => statementLagDormancyCause(events, groups, correction) !== null;

export const latestAppliedLagInstant = (
  outflows: readonly VirtualOutflow[],
): number =>
  outflows.reduce(
    (latest, outflow) => Math.max(latest, outflow.boundAt),
    Number.NEGATIVE_INFINITY,
  );

export type ResolvedStatementLagCorrections = {
  outflows: VirtualOutflow[];
  applied: StatementLagCorrection[];
  refused: StatementLagCorrection[];
  dormant: StatementLagCorrection[];
  appliedExclusions: StatementLagExclusion[];
};

const correctionOutflowId = (
  correction: StatementLagCorrection,
  index: number,
): string => `${correction.sourceId}:${correction.checkedAt}:${index}`;

export const resolveStatementLagCorrections = (
  events: readonly LedgerEvent[],
  groups: readonly TransferGroup[],
  corrections: readonly StatementLagCorrection[] = [],
  exclusions: readonly StatementLagExclusion[] = [],
): ResolvedStatementLagCorrections => {
  const candidates = corrections.filter(
    (correction) =>
      correction.match.explainedSats > 0 &&
      correction.match.candidateLots.length > 0,
  );
  const dormant = candidates.filter((correction) =>
    isDormantStatementLagCorrection(events, groups, correction),
  );
  const eligible = candidates.filter(
    (correction) => !dormant.includes(correction),
  );
  const candidateCounts = new Map<string, number>();

  for (const correction of eligible) {
    for (const lot of correction.match.candidateLots) {
      candidateCounts.set(
        lot.acquisitionEventId,
        (candidateCounts.get(lot.acquisitionEventId) ?? 0) + 1,
      );
    }
  }

  const overlaps = (correction: StatementLagCorrection): boolean =>
    correction.match.candidateLots.some(
      (lot) => (candidateCounts.get(lot.acquisitionEventId) ?? 0) > 1,
    );
  const applied = eligible.filter((correction) => !overlaps(correction));
  const refused = eligible.filter(overlaps);
  const appliedSourceIds = new Set(
    applied.map((correction) => correction.sourceId),
  );
  const exclusionSourceIds = new Set<string>();
  const appliedExclusions = exclusions.filter((exclusion) => {
    if (
      exclusion.sats <= 0 ||
      appliedSourceIds.has(exclusion.sourceId) ||
      exclusionSourceIds.has(exclusion.sourceId)
    ) {
      return false;
    }
    exclusionSourceIds.add(exclusion.sourceId);
    return !isDormantStatementLagCorrection(events, groups, exclusion);
  });
  const correctionOutflows = applied.map((correction, index) => {
    const appliedAt = correction.match.candidateLots.reduce(
      (latest, lot) => Math.max(latest, lot.acquiredAt),
      Number.NEGATIVE_INFINITY,
    );

    return {
      id: correctionOutflowId(correction, index),
      sourceId: correction.sourceId,
      sats: correction.match.explainedSats,
      appliedAt,
      boundAt: appliedAt,
      candidateAcquisitionEventIds: correction.match.candidateLots.map(
        (lot) => lot.acquisitionEventId,
      ),
    };
  });
  let exclusionWalk: LogWalk | null = null;
  const anchorOfExclusion = (exclusion: StatementLagExclusion): number => {
    exclusionWalk ??= orderLog(events, FIFO_LOT_STRATEGY, groups);
    const state = createLotState(initialMovements(exclusionWalk));
    advanceTo(state, exclusionWalk, 0, exclusion.checkedAt);
    const atSource = summariseLots(state)
      .lots.filter((lot) => lot.sourceId === exclusion.sourceId)
      .sort((left, right) => left.acquiredAt - right.acquiredAt);
    const { draws } = drawLots(atSource, exclusion.sats, FIFO_LOT_STRATEGY);
    const anchor = draws.reduce(
      (latest, draw) => Math.max(latest, draw.lot.acquiredAt),
      Number.NEGATIVE_INFINITY,
    );

    return anchor === Number.NEGATIVE_INFINITY ? exclusion.checkedAt : anchor;
  };
  const exclusionOutflows = appliedExclusions.map((exclusion, index) => {
    const appliedAt = anchorOfExclusion(exclusion);

    return {
      id: `${exclusion.sourceId}:${exclusion.checkedAt}:exclusion:${index}`,
      sourceId: exclusion.sourceId,
      sats: exclusion.sats,
      appliedAt,
      boundAt: Math.max(exclusion.checkedAt, appliedAt),
      candidateAcquisitionEventIds: [] as readonly string[],
    };
  });

  return {
    outflows: [...correctionOutflows, ...exclusionOutflows],
    applied,
    refused,
    dormant,
    appliedExclusions,
  };
};

const byCodeUnit = (left: string, right: string): number =>
  left < right ? -1 : left > right ? 1 : 0;

type MutableAllocation = {
  coveredSats: number;
  slices: CarriedBasisSlice[];
};

export const allocateCarriedBasis = (
  correction: StatementLagCorrection,
  draw: VirtualOutflowDraw,
): ReadonlyMap<string, CarriedCandidateBasis> => {
  const ordered = [...correction.match.candidateLots]
    .sort(
      (left, right) =>
        left.acquiredAt - right.acquiredAt ||
        byCodeUnit(left.acquisitionEventId, right.acquisitionEventId),
    )
    .map((lot) => ({
      id: lot.acquisitionEventId,
      allocation: {
        coveredSats: lot.satsRemaining,
        slices: [],
      } as MutableAllocation,
    }));
  let index = 0;
  let candidateRemaining = ordered[0]?.allocation.coveredSats ?? 0;

  const advance = (portion: {
    acquisitionEventId: string;
    acquiredAt: number;
    sats: number;
    basis: number | null;
  }): void => {
    let portionRemaining = portion.sats;
    let allocatedBasis = 0;

    while (portionRemaining > 0 && index < ordered.length) {
      const entry = ordered[index];
      const take = Math.min(candidateRemaining, portionRemaining);

      if (entry !== undefined && take > 0 && portion.basis !== null) {
        const basis =
          portionRemaining === take
            ? portion.basis - allocatedBasis
            : (allocateBasis(portion.basis, portion.sats, take) ?? 0);

        allocatedBasis += basis;
        entry.allocation.slices.push({
          acquisitionEventId: portion.acquisitionEventId,
          acquiredAt: portion.acquiredAt,
          sats: take,
          basis,
        });
      }

      portionRemaining -= take;
      candidateRemaining -= take;

      if (candidateRemaining === 0) {
        index += 1;
        candidateRemaining = ordered[index]?.allocation.coveredSats ?? 0;
      }
    }
  };

  for (const slice of draw.slices) {
    advance({
      acquisitionEventId: slice.acquisitionEventId,
      acquiredAt: slice.acquiredAt,
      sats: slice.sats,
      basis: slice.basis,
    });
  }

  const carried = new Map<string, CarriedCandidateBasis>();

  for (const entry of ordered) {
    const carriedSats = entry.allocation.slices.reduce(
      (total, slice) => total + slice.sats,
      0,
    );

    carried.set(entry.id, {
      coveredSats: entry.allocation.coveredSats,
      slices: entry.allocation.slices,
      fallbackSats: entry.allocation.coveredSats - carriedSats,
    });
  }

  return carried;
};

const carriedBasisByCandidate = (
  resolved: ResolvedStatementLagCorrections,
  draws: ReadonlyMap<string, VirtualOutflowDraw>,
): ReadonlyMap<string, CarriedCandidateBasis> => {
  const carried = new Map<string, CarriedCandidateBasis>();

  resolved.applied.forEach((correction, index) => {
    const draw = draws.get(correctionOutflowId(correction, index));

    if (draw !== undefined) {
      for (const [id, allocation] of allocateCarriedBasis(correction, draw)) {
        carried.set(id, allocation);
      }
    }
  });

  return carried;
};

export const advanceWithVirtualOutflows = (
  state: LotState,
  walk: LogWalk,
  from: number,
  through: number,
  virtualOutflows: readonly VirtualOutflow[],
): number => {
  const ordered = [...virtualOutflows].sort(
    (left, right) =>
      left.appliedAt - right.appliedAt || byCodeUnit(left.id, right.id),
  );
  let index = from;

  for (const virtualOutflow of ordered) {
    if (
      state.appliedVirtualOutflowIds.has(virtualOutflow.id) ||
      through < virtualOutflow.appliedAt
    ) {
      continue;
    }

    index = advanceTo(state, walk, index, virtualOutflow.appliedAt);
    state.appliedVirtualOutflowIds.add(virtualOutflow.id);
    const atSource = state.lots
      .filter((lot) => lot.sourceId === virtualOutflow.sourceId)
      .sort((left, right) => left.acquiredAt - right.acquiredAt);
    const { draws, unbackedSats } = drawLots(
      atSource,
      virtualOutflow.sats,
      walk.strategy,
    );
    state.unbackedSats += unbackedSats;
    state.virtualOutflowDraws.set(virtualOutflow.id, {
      unbackedSats,
      slices: draws.map((draw) => sliceOf(draw, draw.sats, draw.basis)),
    });
    state.lots = openLotsOnly(state.lots);
  }

  return advanceTo(state, walk, index, through);
};

export const readStatementLag = (
  events: readonly LedgerEvent[],
  groups: readonly TransferGroup[],
  prices: PriceSeries,
  statementLag: readonly StatementLagCorrection[] = [],
  statementLagExclusions: readonly StatementLagExclusion[] = [],
): {
  head: ReturnType<typeof headPrice>;
  state: LotState;
  resolved: ResolvedStatementLagCorrections;
  carriedByCandidate: ReadonlyMap<string, CarriedCandidateBasis>;
  lots: Lots;
  currencyByEventId: Map<string, string>;
} => {
  const head = headPrice(usablePrices(prices.points));
  const walk = orderLog(events, FIFO_LOT_STRATEGY, groups);
  const state = createLotState(initialMovements(walk));
  const resolved = resolveStatementLagCorrections(
    events,
    groups,
    statementLag,
    statementLagExclusions,
  );
  const through =
    head === null
      ? Number.POSITIVE_INFINITY
      : Math.max(head.timestamp, latestAppliedLagInstant(resolved.outflows));

  advanceWithVirtualOutflows(state, walk, 0, through, resolved.outflows);

  return {
    head,
    state,
    resolved,
    carriedByCandidate: carriedBasisByCandidate(
      resolved,
      state.virtualOutflowDraws,
    ),
    lots: summariseLots(state),
    currencyByEventId: new Map(
      events.map((event) => [event.id, event.settlementCurrency]),
    ),
  };
};

const ALLOWANCE_FLOOR_SATS = 10_000;
const ALLOWANCE_CAP_SATS = 250_000;
const MAX_STATEMENT_LAG_CANDIDATES = 24;

type Subset = {
  sum: number;
  lots: Lot[];
};

const subsetsOf = (lots: readonly Lot[]): Subset[] => {
  let subsets: Subset[] = [{ sum: 0, lots: [] }];

  for (const lot of lots) {
    subsets = [
      ...subsets,
      ...subsets.map((subset) => ({
        sum: subset.sum + lot.satsRemaining,
        lots: [...subset.lots, lot],
      })),
    ];
  }

  return subsets;
};

const lowerBound = (sums: readonly number[], target: number): number => {
  let low = 0;
  let high = sums.length;

  while (low < high) {
    const mid = Math.floor((low + high) / 2);
    if ((sums[mid] ?? 0) < target) {
      low = mid + 1;
    } else {
      high = mid;
    }
  }

  return low;
};

const upperBound = (sums: readonly number[], target: number): number => {
  let low = 0;
  let high = sums.length;

  while (low < high) {
    const mid = Math.floor((low + high) / 2);
    if ((sums[mid] ?? 0) <= target) {
      low = mid + 1;
    } else {
      high = mid;
    }
  }

  return low;
};

export const matchStatementLag = (
  inputs: StatementLagInputs,
): StatementLagMatch | null => {
  if (inputs.differenceSats <= 0 || inputs.latestPeriodEnd === null) {
    return null;
  }

  const periodEnd = inputs.latestPeriodEnd;
  const walletSourceIds = new Set(inputs.walletSourceIds);
  const candidates = inputs.lots.filter(
    (lot) =>
      lot.basisMinor === null &&
      lot.sourceId !== null &&
      walletSourceIds.has(lot.sourceId) &&
      lot.acquiredAt > periodEnd &&
      lot.acquiredAt <= inputs.checkedAt &&
      lot.satsRemaining > 0,
  );

  if (candidates.length === 0) {
    return null;
  }

  if (candidates.length > MAX_STATEMENT_LAG_CANDIDATES) {
    return null;
  }

  const allowance = Math.min(
    ALLOWANCE_CAP_SATS,
    Math.max(ALLOWANCE_FLOOR_SATS, Math.floor(inputs.differenceSats / 100)),
  );
  const lowSum = inputs.differenceSats - allowance;
  const highSum = inputs.differenceSats;
  const midpoint = Math.floor(candidates.length / 2);
  const leftSubsets = subsetsOf(candidates.slice(0, midpoint));
  const rightSubsets = subsetsOf(candidates.slice(midpoint)).sort(
    (left, right) => left.sum - right.sum,
  );
  const rightSums = rightSubsets.map((subset) => subset.sum);
  const matches: StatementLagMatch[] = [];

  for (const leftSubset of leftSubsets) {
    if (matches.length >= 2) {
      break;
    }

    const from = lowerBound(rightSums, lowSum - leftSubset.sum);
    const to = upperBound(rightSums, highSum - leftSubset.sum);

    for (let index = from; index < to && matches.length < 2; index += 1) {
      const rightSubset = rightSubsets[index];
      if (rightSubset === undefined) {
        continue;
      }
      if (leftSubset.lots.length === 0 && rightSubset.lots.length === 0) {
        continue;
      }
      matches.push({
        explainedSats: leftSubset.sum + rightSubset.sum,
        candidateLots: [...leftSubset.lots, ...rightSubset.lots],
      });
    }
  }

  return matches.length === 1 ? (matches[0] ?? null) : null;
};
