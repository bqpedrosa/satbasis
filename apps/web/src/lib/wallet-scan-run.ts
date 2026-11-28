"use client";

import {
  type ChainBoundaryState,
  type ChainStateRepository,
  type Currency,
  DEEPER_ADDRESS_LIMIT,
  DEFAULT_ADDRESS_LIMIT,
  type DescriptorAccount,
  type ScanFailureCode,
  type Source,
  SUPPORTED_ACCOUNT_TYPE,
  validateDescriptor,
  type WalletChain,
  type WalletDescriptorRecord,
  type WalletScan,
} from "@zk-sats/core";
import {
  type ChainQueryPort,
  type ChainStateWriter,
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
import { getPreferences } from "./preferences-store";

type WalletScanChainState = ChainStateWriter &
  Pick<ChainStateRepository, "listAddresses">;

type WalletScanSourceStore = {
  readWalletDescriptor: (sourceId: string) => Promise<string | null>;
  recordWalletScanOutcome: (
    sourceId: string,
    outcome: WalletScanOutcome,
  ) => Promise<Source | null>;
  listWalletDescriptors: () => Promise<readonly WalletDescriptorRecord[]>;
};

type DeeperChainAnswer = {
  chain: WalletChain;
  boundaryState: ChainBoundaryState | null;
  scannedAddresses: number;
  usedAddresses: number;
  previousHighestIndex: number | null;
  usedBeyondPrevious: boolean;
};

export type DeeperAnswer = {
  chains: {
    external: DeeperChainAnswer;
    internal: DeeperChainAnswer;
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
      deeper: DeeperAnswer | null;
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
  deeper: boolean;
  onProgress?: (scan: WalletScan) => void;
  now?: () => number;
  port?: ChainQueryPort;
  chainState?: WalletScanChainState;
  sources?: WalletScanSourceStore;
  receipts?: (options: WalletReceiptsOptions) => Promise<number>;
  currency?: () => Currency;
};

const CHAINS = ["external", "internal"] as const;

const CHAIN_KEYS: Record<WalletChain, (typeof CHAINS)[number]> = {
  0: "external",
  1: "internal",
};

const highestIndices = (
  addresses: readonly { chain: WalletChain; index: number }[],
): Record<WalletChain, number | null> => {
  const highest: Record<WalletChain, number | null> = { 0: null, 1: null };

  for (const address of addresses) {
    const current = highest[address.chain];

    if (current === null || address.index > current) {
      highest[address.chain] = address.index;
    }
  }

  return highest;
};

const deeperChainAnswer = (
  chain: WalletChain,
  scan: WalletScan,
  highestUsedIndex: number | null,
  previousHighestIndex: number | null,
): DeeperChainAnswer => {
  const entry = scan.chains[CHAIN_KEYS[chain]];

  return {
    chain,
    boundaryState: entry.boundaryState,
    scannedAddresses: entry.scannedAddresses,
    usedAddresses: entry.usedAddresses,
    previousHighestIndex,
    usedBeyondPrevious:
      highestUsedIndex !== null &&
      (previousHighestIndex === null ||
        highestUsedIndex > previousHighestIndex),
  };
};

export const runWalletScan = async ({
  walletId,
  deeper,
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
  currency = () => getPreferences().currency,
}: WalletScanRunOptions): Promise<WalletScanRunResult> => {
  let descriptor: string | null;

  try {
    descriptor = await sources.readWalletDescriptor(walletId);
  } catch {
    return { ok: false, reason: "unavailable" };
  }

  if (descriptor === null) {
    return { ok: false, reason: "unavailable" };
  }

  const validation = validateDescriptor(descriptor, {
    accountType: SUPPORTED_ACCOUNT_TYPE,
    confirmedPrefix: true,
  });

  if (!validation.valid) {
    return { ok: false, reason: "unavailable" };
  }

  const account: DescriptorAccount = {
    descriptor,
    accountType: validation.accountType,
  };

  let previous: Record<WalletChain, number | null>;

  try {
    previous = highestIndices(await chainState.listAddresses(walletId));
  } catch {
    return { ok: false, reason: "unavailable" };
  }

  const storedHighest = Math.max(previous[0] ?? -1, previous[1] ?? -1);
  const limit = deeper
    ? DEEPER_ADDRESS_LIMIT
    : Math.min(
        DEEPER_ADDRESS_LIMIT,
        Math.max(DEFAULT_ADDRESS_LIMIT, storedHighest + 1),
      );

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
      settlementCurrency: currency(),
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

  if (!deeper) {
    return {
      ok: true,
      scan: result.scan,
      receipts: written,
      source: stamped,
      deeper: null,
    };
  }

  const chains = {
    external: deeperChainAnswer(
      0,
      result.scan,
      result.walk.external.highestUsedIndex,
      previous[0],
    ),
    internal: deeperChainAnswer(
      1,
      result.scan,
      result.walk.internal.highestUsedIndex,
      previous[1],
    ),
  };

  return {
    ok: true,
    scan: result.scan,
    receipts: written,
    source: stamped,
    deeper: {
      chains,
      addresses: CHAINS.reduce(
        (total, chain) => total + result.scan.chains[chain].scannedAddresses,
        0,
      ),
      outputs: result.scan.utxoCount,
      receipts: written,
    },
  };
};
