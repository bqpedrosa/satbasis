import type { Lot } from "./lots";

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
