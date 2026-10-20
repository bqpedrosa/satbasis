import type { Address } from "../contract";
import {
  type AccountKey,
  type AddressPoint,
  addressFromKey,
  type DescriptorAccount,
  parseAccountKey,
  type WalletChain,
} from "./bip84";

export const UNUSED_ADDRESS_GAP = 20;
export const DEFAULT_ADDRESS_LIMIT = 20;

const INVALID_LIMIT_MESSAGE = "The address limit must be a positive integer";
const INVALID_USED_INDEX_MESSAGE =
  "A used index must be a non-negative integer";

export type DerivedAddress = AddressPoint & Pick<Address, "used">;

export const CHAIN_BOUNDARY_STATES = [
  "complete",
  "limitReachedBoundaryUsed",
  "limitReachedBoundaryUnused",
] as const;

export type ChainBoundaryState = (typeof CHAIN_BOUNDARY_STATES)[number];

export type ChainWalk = {
  chain: WalletChain;
  addresses: readonly DerivedAddress[];
  state: ChainBoundaryState;
  highestUsedIndex: number | null;
  usedCount: number;
  scannedCount: number;
  boundaryUsed: boolean;
};

export type ChainWalkOptions = {
  usedIndices?: readonly number[];
  limit?: number;
};

export type WalletWalk = {
  external: ChainWalk;
  internal: ChainWalk;
};

export type WalletWalkOptions = {
  usedIndices?: {
    external?: readonly number[];
    internal?: readonly number[];
  };
  limit?: number;
};

const assertLimit = (limit: number): void => {
  if (!Number.isSafeInteger(limit) || limit < 1) {
    throw new Error(INVALID_LIMIT_MESSAGE);
  }
};

const assertUsedIndices = (usedIndices: readonly number[]): void => {
  for (const index of usedIndices) {
    if (!Number.isSafeInteger(index) || index < 0) {
      throw new Error(INVALID_USED_INDEX_MESSAGE);
    }
  }
};

const boundaryStateOf = (
  gapProven: boolean,
  boundaryUsed: boolean,
): ChainBoundaryState => {
  if (gapProven) {
    return "complete";
  }

  return boundaryUsed
    ? "limitReachedBoundaryUsed"
    : "limitReachedBoundaryUnused";
};

const walkChain = (
  key: AccountKey,
  chain: WalletChain,
  usedIndices: readonly number[],
  limit: number,
): ChainWalk => {
  const used = new Set(usedIndices);
  const addresses: DerivedAddress[] = [];
  let highestUsedIndex: number | null = null;
  let unusedRun = 0;
  let gapProven = false;

  while (addresses.length < limit) {
    const index = addresses.length;
    const isUsed = used.has(index);

    addresses.push({ ...addressFromKey(key, chain, index), used: isUsed });

    if (isUsed) {
      highestUsedIndex = index;
      unusedRun = 0;
    } else {
      unusedRun += 1;
    }

    if (unusedRun === UNUSED_ADDRESS_GAP) {
      gapProven = true;
      break;
    }
  }

  const boundaryUsed = addresses[addresses.length - 1].used;

  return {
    chain,
    addresses,
    state: boundaryStateOf(gapProven, boundaryUsed),
    highestUsedIndex,
    usedCount: addresses.filter((address) => address.used).length,
    scannedCount: addresses.length,
    boundaryUsed,
  };
};

export const deriveChain = (
  account: DescriptorAccount,
  chain: WalletChain,
  options: ChainWalkOptions = {},
): ChainWalk => {
  const usedIndices = options.usedIndices ?? [];
  const limit = options.limit ?? DEFAULT_ADDRESS_LIMIT;

  assertLimit(limit);
  assertUsedIndices(usedIndices);

  return walkChain(parseAccountKey(account), chain, usedIndices, limit);
};

export const deriveWalletChains = (
  account: DescriptorAccount,
  options: WalletWalkOptions = {},
): WalletWalk => {
  const external = options.usedIndices?.external ?? [];
  const internal = options.usedIndices?.internal ?? [];
  const limit = options.limit ?? DEFAULT_ADDRESS_LIMIT;

  assertLimit(limit);
  assertUsedIndices(external);
  assertUsedIndices(internal);

  const key = parseAccountKey(account);

  return {
    external: walkChain(key, 0, external, limit),
    internal: walkChain(key, 1, internal, limit),
  };
};
