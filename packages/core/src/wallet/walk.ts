import type { AccountType, Address, ChainBoundaryState } from "../contract";
import {
  type AccountKey,
  type AddressPoint,
  addressFromKey,
  type DescriptorAccount,
  parseAccountKey,
  type WalletChain,
} from "./bip84";

export { CHAIN_BOUNDARY_STATES } from "../contract";

export const UNUSED_ADDRESS_GAP = 20;
export const DEFAULT_ADDRESS_LIMIT = 20;
export const EXTENSION_BATCH_SIZE = 100;

const INVALID_LIMIT_MESSAGE = "The address limit must be a positive integer";
const INVALID_USED_INDEX_MESSAGE =
  "A used index must be a non-negative integer";

export type DerivedAddress = AddressPoint & Pick<Address, "used">;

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

export type GapWalkState = {
  highestUsedIndex: number | null;
  unusedRun: number;
  gapProven: boolean;
};

export type GapWalkSeed = {
  highestUsedIndex: number | null;
  unusedRun: number;
};

export type StoredGapState = GapWalkState & {
  depth: number;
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

export const boundaryStateOf = (
  gapProven: boolean,
  boundaryUsed: boolean,
  stopped: boolean,
): ChainBoundaryState => {
  if (stopped) {
    return "inconclusive";
  }

  if (gapProven) {
    return "complete";
  }

  return boundaryUsed
    ? "limitReachedBoundaryUsed"
    : "limitReachedBoundaryUnused";
};

export const initialGapWalk = (
  seed: Partial<GapWalkSeed> = {},
): GapWalkState => ({
  highestUsedIndex: seed.highestUsedIndex ?? null,
  unusedRun: Math.min(seed.unusedRun ?? 0, UNUSED_ADDRESS_GAP - 1),
  gapProven: false,
});

export const storedGapState = (
  addresses: readonly Pick<Address, "index" | "used">[],
): StoredGapState => {
  let highestUsedIndex: number | null = null;
  let depth = 0;

  for (const address of addresses) {
    depth = Math.max(depth, address.index + 1);

    if (
      address.used &&
      (highestUsedIndex === null || address.index > highestUsedIndex)
    ) {
      highestUsedIndex = address.index;
    }
  }

  const unusedRun =
    highestUsedIndex === null
      ? addresses.length
      : addresses.filter((address) => address.index > highestUsedIndex).length;

  return {
    highestUsedIndex,
    unusedRun,
    gapProven: unusedRun >= UNUSED_ADDRESS_GAP,
    depth,
  };
};

export const observeGapWalk = (
  state: GapWalkState,
  index: number,
  used: boolean,
): GapWalkState => {
  const unusedRun = used ? 0 : state.unusedRun + 1;

  return {
    highestUsedIndex: used ? index : state.highestUsedIndex,
    unusedRun,
    gapProven: unusedRun === UNUSED_ADDRESS_GAP,
  };
};

export const completedChainWalk = (
  chain: WalletChain,
  addresses: readonly DerivedAddress[],
  state: GapWalkState,
  stopped = false,
): ChainWalk => {
  const boundaryUsed = addresses[addresses.length - 1]?.used ?? false;

  return {
    chain,
    addresses,
    state: boundaryStateOf(state.gapProven, boundaryUsed, stopped),
    highestUsedIndex: state.highestUsedIndex,
    usedCount: addresses.filter((address) => address.used).length,
    scannedCount: addresses.length,
    boundaryUsed,
  };
};

const walkChain = (
  key: AccountKey,
  accountType: AccountType,
  chain: WalletChain,
  usedIndices: readonly number[],
  limit: number,
): ChainWalk => {
  const used = new Set(usedIndices);
  const addresses: DerivedAddress[] = [];
  let state = initialGapWalk();

  while (addresses.length < limit) {
    const index = addresses.length;
    const isUsed = used.has(index);

    addresses.push({
      ...addressFromKey(key, accountType, chain, index),
      used: isUsed,
    });
    state = observeGapWalk(state, index, isUsed);

    if (state.gapProven) {
      break;
    }
  }

  return completedChainWalk(chain, addresses, state);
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

  return walkChain(
    parseAccountKey(account),
    account.accountType,
    chain,
    usedIndices,
    limit,
  );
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
    external: walkChain(key, account.accountType, 0, external, limit),
    internal: walkChain(key, account.accountType, 1, internal, limit),
  };
};
