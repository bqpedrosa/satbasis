import {
  type ChainBoundaryState,
  type ChainScan,
  type ChainStateRepository,
  type ChainStateUtxo,
  type ChainWalk,
  completedChainWalk,
  DEFAULT_ADDRESS_LIMIT,
  type DerivedAddress,
  type DescriptorAccount,
  deriveAddress,
  initialGapWalk,
  observeGapWalk,
  type ScanFailureCode,
  type WalletChain,
  type WalletScan,
  type WalletWalk,
} from "@zk-sats/core";
import { type ChainQueryPort, isChainQueryFailure } from "./chain-query";
import {
  makeAddressRows,
  makeUtxoRows,
  mergeObservedSpends,
  type ObservedOutpointSpend,
  type ObservedWalletUtxo,
  outpointKey,
} from "./scan-rows";

const DEFAULT_POOL_WIDTH = 4;

const waitFor = (ms: number): Promise<void> =>
  new Promise((resolve) => {
    setTimeout(resolve, ms);
  });

export type ChainStateWriter = Pick<
  ChainStateRepository,
  "recordAddresses" | "recordUtxos" | "removeWalletChainState" | "listUtxos"
>;

export type ScanWalletOptions = {
  walletId: string;
  account: DescriptorAccount;
  port: ChainQueryPort;
  repository: ChainStateWriter;
  limit?: number;
  wait?: (ms: number) => Promise<void>;
  onProgress?: (scan: WalletScan) => void;
};

export type WalletScanResult =
  | { ok: true; scan: WalletScan; walk: WalletWalk }
  | { ok: false; code: ScanFailureCode; scan: WalletScan };

type ScanTarget = {
  chain: WalletChain;
  index: number;
  address: string;
};

type ScanStage = "query" | "write";

type ObservedWalk = {
  account: DescriptorAccount;
  chain: WalletChain;
  limit: number;
  query: (address: string) => Promise<number>;
  wait: (ms: number) => Promise<void>;
  shouldStop: () => boolean;
  onObserved: (chain: WalletChain, index: number, used: boolean) => void;
};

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

const paced = async <T>(
  run: () => Promise<T>,
  wait: (ms: number) => Promise<void>,
): Promise<T> => {
  while (true) {
    try {
      return await run();
    } catch (error) {
      if (
        isChainQueryFailure(error) &&
        error.code === "CHAIN_RATE_LIMITED" &&
        error.retryAfterMs !== undefined
      ) {
        await wait(error.retryAfterMs);
        continue;
      }

      throw error;
    }
  }
};

const observedWalk = async ({
  account,
  chain,
  limit,
  query,
  wait,
  shouldStop,
  onObserved,
}: ObservedWalk): Promise<ChainWalk | null> => {
  const addresses: DerivedAddress[] = [];
  let state = initialGapWalk();

  while (addresses.length < limit) {
    if (shouldStop()) {
      return null;
    }

    const index = addresses.length;
    const point = deriveAddress(account, chain, index);
    const used = (await paced(() => query(point.address), wait)) > 0;

    addresses.push({ ...point, used });
    onObserved(chain, index, used);
    state = observeGapWalk(state, index, used);

    if (state.gapProven) {
      break;
    }
  }

  return completedChainWalk(chain, addresses, state);
};

const usedTargets = (walk: WalletWalk): ScanTarget[] => [
  ...walk.external.addresses.flatMap((address) =>
    address.used
      ? [
          {
            chain: 0 as const,
            index: address.index,
            address: address.address,
          },
        ]
      : [],
  ),
  ...walk.internal.addresses.flatMap((address) =>
    address.used
      ? [
          {
            chain: 1 as const,
            index: address.index,
            address: address.address,
          },
        ]
      : [],
  ),
];

const byChainThenVout = (
  left: ObservedWalletUtxo,
  right: ObservedWalletUtxo,
): number =>
  left.chain - right.chain ||
  left.index - right.index ||
  left.utxo.vout - right.utxo.vout;

const needsSpendObservation = (row: ChainStateUtxo): boolean =>
  row.spentBlockHeight === null || row.spentBlockHeight === undefined;

const observedSpends = async (
  stored: readonly ChainStateUtxo[],
  observedOutpoints: ReadonlySet<string>,
  port: ChainQueryPort,
  wait: (ms: number) => Promise<void>,
): Promise<ObservedOutpointSpend[]> => {
  const candidates = stored.filter(
    (row) =>
      needsSpendObservation(row) && !observedOutpoints.has(outpointKey(row)),
  );
  const spends: ObservedOutpointSpend[] = [];

  await runPooled(candidates, DEFAULT_POOL_WIDTH, async (row) => {
    const answer = await paced(() => port.outspend(row.txid, row.vout), wait);

    if (answer.spent) {
      spends.push({
        txid: row.txid,
        vout: row.vout,
        spentByTxid: answer.txid,
        blockHeight: answer.blockHeight,
        blockTime: answer.blockTime,
      });
    }
  });

  return spends;
};

const rowsOfSpendTxid = (
  stored: readonly ChainStateUtxo[],
  spends: readonly ObservedOutpointSpend[],
): Map<string, ChainStateUtxo[]> => {
  const storedByOutpoint = new Map(
    stored.map((row) => [outpointKey(row), row] as const),
  );
  const rowsByTxid = new Map<string, ChainStateUtxo[]>();
  const add = (txid: string, row: ChainStateUtxo): void => {
    const rows = rowsByTxid.get(txid) ?? [];
    rows.push(row);
    rowsByTxid.set(txid, rows);
  };

  for (const row of stored) {
    if (typeof row.spentByTxid === "string") {
      add(row.spentByTxid, row);
    }
  }

  for (const spend of spends) {
    const row = storedByOutpoint.get(outpointKey(spend));

    if (row !== undefined) {
      add(spend.spentByTxid, row);
    }
  }

  return rowsByTxid;
};

const observedSpendFees = async (
  stored: readonly ChainStateUtxo[],
  spends: readonly ObservedOutpointSpend[],
  port: ChainQueryPort,
  wait: (ms: number) => Promise<void>,
): Promise<Map<string, number>> => {
  const fees = new Map<string, number>();
  const rowsByTxid = rowsOfSpendTxid(stored, spends);
  const txids = [...rowsByTxid.keys()]
    .filter((txid) =>
      (rowsByTxid.get(txid) ?? []).some(
        (row) => row.spentFeeSats === null || row.spentFeeSats === undefined,
      ),
    )
    .sort((left, right) => (left < right ? -1 : left > right ? 1 : 0));

  for (const txid of txids) {
    const answer = await paced(() => port.transaction(txid), wait);

    fees.set(txid, answer.feeSats);
  }

  return fees;
};

export const scanWallet = async ({
  walletId,
  account,
  port,
  repository,
  limit = DEFAULT_ADDRESS_LIMIT,
  wait = waitFor,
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
    let failure: unknown = null;
    const walks: Record<WalletChain, ChainWalk | null> = { 0: null, 1: null };

    const walk = async (chain: WalletChain): Promise<void> => {
      try {
        walks[chain] = await observedWalk({
          account,
          chain,
          limit,
          query: (address) => port.transactionCount(address),
          wait,
          shouldStop: () => failure !== null,
          onObserved: (_chain, index, used) => {
            scanned[chain] += 1;

            if (used) {
              usedIndices[chain].push(index);
            }

            onProgress?.(snapshot(0));
          },
        });
      } catch (error) {
        failure = failure ?? error;
      }
    };

    await Promise.all([walk(0), walk(1)]);

    if (failure !== null) {
      throw failure;
    }

    const walkResult: WalletWalk = {
      external: walks[0] as ChainWalk,
      internal: walks[1] as ChainWalk,
    };
    const observations: ObservedWalletUtxo[] = [];

    await runPooled(
      usedTargets(walkResult),
      DEFAULT_POOL_WIDTH,
      async (target) => {
        const utxos = await paced(() => port.utxos(target.address), wait);

        observations.push(
          ...utxos.map((utxo) => ({
            walletId,
            chain: target.chain,
            index: target.index,
            utxo,
          })),
        );
      },
    );

    observations.sort(byChainThenVout);

    const addressRows = makeAddressRows(walletId, walkResult);
    const utxoRows = makeUtxoRows(observations);

    stage = "write";

    await repository.recordAddresses(addressRows);

    stage = "write";

    const stored = await repository.listUtxos(walletId);
    const observedOutpoints = new Set(
      observations.map((observation) => outpointKey(observation.utxo)),
    );

    stage = "query";

    const spends = await observedSpends(stored, observedOutpoints, port, wait);
    const fees = await observedSpendFees(stored, spends, port, wait);
    const merged = mergeObservedSpends(stored, spends, fees);

    stage = "write";

    await repository.recordUtxos([...utxoRows, ...merged]);

    return {
      ok: true,
      scan: completedScan(walkResult, utxoRows.length, limit),
      walk: walkResult,
    };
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
