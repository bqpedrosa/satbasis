import {
  type ChainBoundaryState,
  type ChainScan,
  type ChainStateRepository,
  DEFAULT_ADDRESS_LIMIT,
  type DescriptorAccount,
  deriveWalletChains,
  type ScanFailureCode,
  type WalletChain,
  type WalletScan,
  type WalletWalk,
} from "@zk-sats/core";
import { type ChainQueryPort, isChainQueryFailure } from "./chain-query";
import {
  makeAddressRows,
  makeUtxoRows,
  type ObservedWalletUtxo,
} from "./scan-rows";

const DEFAULT_POOL_WIDTH = 4;

export type ChainStateWriter = Pick<
  ChainStateRepository,
  "recordAddresses" | "recordUtxos" | "removeWalletChainState"
>;

export type ScanWalletOptions = {
  walletId: string;
  account: DescriptorAccount;
  port: ChainQueryPort;
  repository: ChainStateWriter;
  limit?: number;
  onProgress?: (scan: WalletScan) => void;
};

export type WalletScanResult =
  | { ok: true; scan: WalletScan }
  | { ok: false; code: ScanFailureCode; scan: WalletScan };

type ScanTarget = {
  chain: WalletChain;
  index: number;
  address: string;
};

type ScanStage = "query" | "write";

const chainScan = (
  gapLimit: number,
  scannedAddresses: number,
  usedAddresses: number,
  boundaryState: ChainBoundaryState | null,
): ChainScan => ({
  gapLimit,
  scannedAddresses,
  usedAddresses,
  boundaryState,
});

const completedScan = (
  walk: WalletWalk,
  utxoCount: number,
  gapLimit: number,
): WalletScan => ({
  status: "complete",
  utxoCount,
  chains: {
    external: chainScan(
      gapLimit,
      walk.external.scannedCount,
      walk.external.usedCount,
      walk.external.state,
    ),
    internal: chainScan(
      gapLimit,
      walk.internal.scannedCount,
      walk.internal.usedCount,
      walk.internal.state,
    ),
  },
});

const failedScan = (gapLimit: number): WalletScan => ({
  status: "error",
  utxoCount: 0,
  chains: {
    external: chainScan(gapLimit, 0, 0, null),
    internal: chainScan(gapLimit, 0, 0, null),
  },
});

const runPooled = async <T>(
  items: readonly T[],
  width: number,
  run: (item: T) => Promise<void>,
): Promise<void> => {
  let next = 0;
  let failure: unknown = null;

  const worker = async (): Promise<void> => {
    while (failure === null && next < items.length) {
      const item = items[next];
      next += 1;

      try {
        await run(item);
      } catch (error) {
        failure = failure ?? error;
      }
    }
  };

  const workers = Math.max(1, Math.min(width, items.length));

  await Promise.all(Array.from({ length: workers }, worker));

  if (failure !== null) {
    throw failure;
  }
};

const failureCodeOf = (error: unknown): ScanFailureCode =>
  isChainQueryFailure(error) ? error.code : "CHAIN_QUERY_FAILED";

const discardChainState = async (
  repository: ChainStateWriter,
  walletId: string,
): Promise<void> => {
  try {
    await repository.removeWalletChainState(walletId);
  } catch {
    return;
  }
};

const scanTargets = (walk: WalletWalk): ScanTarget[] => [
  ...walk.external.addresses.map(
    (address): ScanTarget => ({
      chain: 0,
      index: address.index,
      address: address.address,
    }),
  ),
  ...walk.internal.addresses.map(
    (address): ScanTarget => ({
      chain: 1,
      index: address.index,
      address: address.address,
    }),
  ),
];

const byChainThenVout = (
  left: ObservedWalletUtxo,
  right: ObservedWalletUtxo,
): number =>
  left.chain - right.chain ||
  left.index - right.index ||
  left.utxo.vout - right.utxo.vout;

export const scanWallet = async ({
  walletId,
  account,
  port,
  repository,
  limit = DEFAULT_ADDRESS_LIMIT,
  onProgress,
}: ScanWalletOptions): Promise<WalletScanResult> => {
  const scanned: Record<WalletChain, number> = { 0: 0, 1: 0 };
  const usedIndices: Record<WalletChain, number[]> = { 0: [], 1: [] };
  let stage: ScanStage = "query";

  const snapshot = (utxoCount: number): WalletScan => ({
    status: "scanning",
    utxoCount,
    chains: {
      external: chainScan(limit, scanned[0], usedIndices[0].length, null),
      internal: chainScan(limit, scanned[1], usedIndices[1].length, null),
    },
  });

  try {
    const discovered = scanTargets(deriveWalletChains(account, { limit }));
    const used: ScanTarget[] = [];

    await runPooled(discovered, DEFAULT_POOL_WIDTH, async (target) => {
      const transactionCount = await port.transactionCount(target.address);

      if (transactionCount > 0) {
        usedIndices[target.chain].push(target.index);
        used.push(target);
      }

      scanned[target.chain] += 1;
      onProgress?.(snapshot(0));
    });

    const observations: ObservedWalletUtxo[] = [];

    await runPooled(used, DEFAULT_POOL_WIDTH, async (target) => {
      const utxos = await port.utxos(target.address);

      observations.push(
        ...utxos.map((utxo) => ({
          walletId,
          chain: target.chain,
          index: target.index,
          utxo,
        })),
      );
    });

    observations.sort(byChainThenVout);

    const walk = deriveWalletChains(account, {
      usedIndices: { external: usedIndices[0], internal: usedIndices[1] },
      limit,
    });
    const addressRows = makeAddressRows(walletId, walk);
    const utxoRows = makeUtxoRows(observations);

    stage = "write";

    await repository.recordAddresses(addressRows);
    await repository.recordUtxos(utxoRows);

    return { ok: true, scan: completedScan(walk, utxoRows.length, limit) };
  } catch (error) {
    await discardChainState(repository, walletId);

    return {
      ok: false,
      code:
        stage === "write" ? "CHAIN_STATE_WRITE_FAILED" : failureCodeOf(error),
      scan: failedScan(limit),
    };
  }
};
