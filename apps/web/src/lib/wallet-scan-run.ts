"use client";

import {
  type AccountType,
  type Address,
  type ChainBoundaryState,
  type ChainStateRepository,
  type Currency,
  DEFAULT_ADDRESS_LIMIT,
  type DescriptorAccount,
  EXTENSION_BATCH_SIZE,
  makeCoverageId,
  type ScanFailureCode,
  type ScriptType,
  type Source,
  type StoredGapState,
  storedGapState,
  UNUSED_ADDRESS_GAP,
  validateDescriptor,
  type WalletChain,
  type WalletCoverage,
  type WalletDescriptorRecord,
  type WalletScan,
} from "@satbasis/core";
import {
  type ChainQueryPort,
  type ChainStateWriter,
  type ChainWalkPlan,
  createChainQueryPort,
  scanWallet,
} from "./chain";
import {
  chainStateRepository,
  listWalletDescriptors,
  readWalletDescriptor,
  recordWalletReceipts,
  recordWalletScanOutcome,
  type WalletReceiptsOptions,
  type WalletScanOutcome,
} from "./db";
import { readValuationCurrency } from "./valuation-currency";

type WalletScanChainState = ChainStateWriter &
  Pick<ChainStateRepository, "listAddresses" | "recordCoverage">;

type WalletScanSourceStore = {
  readWalletDescriptor: (
    sourceId: string,
  ) => Promise<WalletDescriptorRecord | null>;
  recordWalletScanOutcome: (
    sourceId: string,
    outcome: WalletScanOutcome,
  ) => Promise<Source | null>;
  listWalletDescriptors: () => Promise<readonly WalletDescriptorRecord[]>;
};

type ExtensionChainAnswer = {
  chain: WalletChain;
  boundaryState: ChainBoundaryState | null;
  scannedAddresses: number;
  usedAddresses: number;
  walkedTo: number;
  previousHighestIndex: number | null;
  usedBeyondPrevious: boolean;
  observedBeyond: boolean;
};

export type ExtensionAnswer = {
  chains: {
    external: ExtensionChainAnswer;
    internal: ExtensionChainAnswer;
  };
  addresses: number;
  outputs: number;
  receipts: number;
};

export type WalletScanRunResult =
  | {
      ok: true;
      scan: WalletScan;
      receipts: number;
      source: Source;
      extension: ExtensionAnswer | null;
    }
  | {
      ok: false;
      reason: "scan";
      code: ScanFailureCode;
      scan: WalletScan;
      source: Source;
    }
  | { ok: false; reason: "receipts"; scan: WalletScan; source: Source }
  | { ok: false; reason: "unavailable" };

export type WalletScanRunOptions = {
  walletId: string;
  extend: boolean;
  onProgress?: (scan: WalletScan) => void;
  now?: () => number;
  port?: ChainQueryPort;
  chainState?: WalletScanChainState;
  sources?: WalletScanSourceStore;
  receipts?: (options: WalletReceiptsOptions) => Promise<number>;
  currency?: () => Currency | Promise<Currency>;
};

const CHAINS = ["external", "internal"] as const;

const ACCOUNT_TYPE_BY_SCRIPT_TYPE: Record<ScriptType, AccountType> = {
  p2wpkh: "nativeSegwit",
  "p2sh-p2wpkh": "nestedSegwit",
  p2pkh: "legacy",
  p2tr: "taproot",
};

const CHAIN_KEYS: Record<WalletChain, (typeof CHAINS)[number]> = {
  0: "external",
  1: "internal",
};

const addressesOfChain = (
  addresses: readonly Address[],
  chain: WalletChain,
): readonly Address[] => addresses.filter((address) => address.chain === chain);

const refreshIndices = (
  rows: readonly Address[],
  gap: StoredGapState,
): number[] => {
  const indices = new Set<number>();

  for (const row of rows) {
    if (
      row.used ||
      (gap.highestUsedIndex !== null && row.index < gap.highestUsedIndex)
    ) {
      indices.add(row.index);
    }
  }

  const tailStart =
    gap.highestUsedIndex === null ? 0 : gap.highestUsedIndex + 1;
  const tailEnd = tailStart + UNUSED_ADDRESS_GAP - 1;

  for (let index = tailStart; index <= tailEnd; index += 1) {
    indices.add(index);
  }

  return [...indices].sort((left, right) => left - right);
};

const chainPlan = (
  rows: readonly Address[],
  extend: boolean,
): ChainWalkPlan => {
  const gap = storedGapState(rows);

  if (extend) {
    return gap.gapProven
      ? { mode: "skip", state: gap }
      : {
          mode: "walk",
          start: gap.depth,
          limit: gap.depth + EXTENSION_BATCH_SIZE,
          seed: gap,
        };
  }

  if (gap.depth === 0) {
    return {
      mode: "walk",
      start: 0,
      limit: DEFAULT_ADDRESS_LIMIT,
      seed: gap,
    };
  }

  return { mode: "refresh", indices: refreshIndices(rows, gap) };
};

const walkedTo = (
  rows: readonly { index: number }[],
  storedDepth: number,
): number =>
  rows.reduce((depth, row) => Math.max(depth, row.index + 1), storedDepth);

const coverageOf = (
  walletId: string,
  chain: WalletChain,
  walked: readonly { index: number }[],
  storedDepth: number,
  at: number,
): WalletCoverage | null =>
  walkedTo(walked, storedDepth) > storedDepth
    ? {
        id: makeCoverageId({ walletId, chain }),
        walletId,
        chain,
        coveredAt: at,
      }
    : null;

const extensionChainAnswer = (
  chain: WalletChain,
  scan: WalletScan,
  highestUsedIndex: number | null,
  previousHighestIndex: number | null,
  walkedToIndex: number,
  observedBeyond: boolean,
): ExtensionChainAnswer => {
  const entry = scan.chains[CHAIN_KEYS[chain]];

  return {
    chain,
    boundaryState: entry.boundaryState,
    scannedAddresses: entry.scannedAddresses,
    usedAddresses: entry.usedAddresses,
    walkedTo: walkedToIndex,
    previousHighestIndex,
    usedBeyondPrevious:
      highestUsedIndex !== null &&
      (previousHighestIndex === null ||
        highestUsedIndex > previousHighestIndex),
    observedBeyond,
  };
};

export const runWalletScan = async ({
  walletId,
  extend,
  onProgress,
  now = Date.now,
  port = createChainQueryPort(),
  chainState = chainStateRepository,
  sources = {
    readWalletDescriptor,
    recordWalletScanOutcome,
    listWalletDescriptors,
  },
  receipts = recordWalletReceipts,
  currency = readValuationCurrency,
}: WalletScanRunOptions): Promise<WalletScanRunResult> => {
  let record: WalletDescriptorRecord | null;

  try {
    record = await sources.readWalletDescriptor(walletId);
  } catch {
    return { ok: false, reason: "unavailable" };
  }

  if (record === null) {
    return { ok: false, reason: "unavailable" };
  }

  const descriptor = record.descriptor;
  const scriptType = record.scriptType ?? "p2wpkh";
  const accountType = ACCOUNT_TYPE_BY_SCRIPT_TYPE[scriptType] ?? null;

  if (accountType === null) {
    return { ok: false, reason: "unavailable" };
  }

  const validation = validateDescriptor(descriptor, {
    accountType,
    confirmedPrefix: true,
  });

  if (!validation.valid) {
    return { ok: false, reason: "unavailable" };
  }

  const account: DescriptorAccount = {
    descriptor,
    accountType: validation.accountType,
  };

  let stored: readonly Address[];

  try {
    stored = await chainState.listAddresses(walletId);
  } catch {
    return { ok: false, reason: "unavailable" };
  }

  const chains = {
    external: addressesOfChain(stored, 0),
    internal: addressesOfChain(stored, 1),
  };
  const gaps: Record<WalletChain, StoredGapState> = {
    0: storedGapState(chains.external),
    1: storedGapState(chains.internal),
  };
  const plans: Record<WalletChain, ChainWalkPlan> = {
    0: chainPlan(chains.external, extend),
    1: chainPlan(chains.internal, extend),
  };
  const limit = Math.max(gaps[0].depth, gaps[1].depth, DEFAULT_ADDRESS_LIMIT);

  const started = await sources
    .recordWalletScanOutcome(walletId, {
      status: "syncing",
      lastError: null,
      at: now(),
    })
    .catch(() => null);

  if (started === null) {
    return { ok: false, reason: "unavailable" };
  }

  const result = await scanWallet({
    walletId,
    account,
    port,
    repository: chainState,
    limit,
    plans,
    onProgress,
  });
  const at = now();
  const stamped = await sources
    .recordWalletScanOutcome(walletId, {
      status: result.ok ? "active" : "error",
      lastError: result.code,
      at,
    })
    .catch(() => null);

  if (stamped === null) {
    return { ok: false, reason: "unavailable" };
  }

  if (result.ok) {
    const reached = [result.walk.external, result.walk.internal] as const;
    const coverage = [
      coverageOf(walletId, 0, reached[0].addresses, gaps[0].depth, at),
      coverageOf(walletId, 1, reached[1].addresses, gaps[1].depth, at),
    ].filter((row): row is WalletCoverage => row !== null);

    if (coverage.length > 0) {
      await chainState.recordCoverage(coverage).catch(() => null);
    }
  }

  if (!result.ok) {
    return {
      ok: false,
      reason: "scan",
      code: result.code,
      scan: result.scan,
      source: stamped,
    };
  }

  let written: number;

  try {
    const walletSources = await sources.listWalletDescriptors();

    written = await receipts({
      sourceId: stamped.id,
      sourceLabel: stamped.label,
      settlementCurrency: await currency(),
      now: at,
      walletSources,
    });
  } catch {
    return {
      ok: false,
      reason: "receipts",
      scan: result.scan,
      source: stamped,
    };
  }

  if (!extend) {
    return {
      ok: true,
      scan: result.scan,
      receipts: written,
      source: stamped,
      extension: null,
    };
  }

  return {
    ok: true,
    scan: result.scan,
    receipts: written,
    source: stamped,
    extension: {
      chains: {
        external: extensionChainAnswer(
          0,
          result.scan,
          result.walk.external.highestUsedIndex,
          gaps[0].highestUsedIndex,
          walkedTo(result.walk.external.addresses, gaps[0].depth),
          result.observedBeyond[0],
        ),
        internal: extensionChainAnswer(
          1,
          result.scan,
          result.walk.internal.highestUsedIndex,
          gaps[1].highestUsedIndex,
          walkedTo(result.walk.internal.addresses, gaps[1].depth),
          result.observedBeyond[1],
        ),
      },
      addresses: CHAINS.reduce(
        (total, chain) => total + result.scan.chains[chain].scannedAddresses,
        0,
      ),
      outputs: result.scan.utxoCount,
      receipts: written,
    },
  };
};
