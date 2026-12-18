import type { LedgerEvent } from "../contract";
import type { TransferGroup } from "../ledger";
import { computeLots } from "./compute-lots";
import { drawLots, openLotsOnly } from "./consume";
import type { Lot } from "./lots";
import { FIFO_LOT_STRATEGY } from "./strategy";
import {
  advanceTo,
  createLotState,
  initialMovements,
  type LogWalk,
  type LotState,
  orderLog,
  summariseLots,
  type VirtualOutflow,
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
  statementLandedAt: readonly number[];
};

export type StatementLagExclusion = {
  sourceId: string;
  sats: number;
  checkedAt: number;
  ledgerSats: number;
  statementLandedAt: readonly number[];
};

export type StatementLagDormancyInputs = {
  sourceId: string;
  checkedAt: number;
  ledgerSats: number;
  statementLandedAt: readonly number[];
};

export type StatementLagDormancyCause = "statementLanded" | "ledgerMismatch";

export const statementLagDormancyCause = (
  events: readonly LedgerEvent[],
  groups: readonly TransferGroup[],
  correction: StatementLagDormancyInputs,
): StatementLagDormancyCause | null => {
  if (
    correction.statementLandedAt.some(
      (landedAt) => landedAt > correction.checkedAt,
    )
  ) {
    return "statementLanded";
  }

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
      id: `${correction.sourceId}:${correction.checkedAt}:${index}`,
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
    const { unbackedSats } = drawLots(
      atSource,
      virtualOutflow.sats,
      walk.strategy,
    );
    state.unbackedSats += unbackedSats;
    state.lots = openLotsOnly(state.lots);
  }

  return advanceTo(state, walk, index, through);
};

const ALLOWANCE_FLOOR_SATS = 10_000;
const ALLOWANCE_CAP_SATS = 250_000;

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
