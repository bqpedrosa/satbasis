import {
  type AddressPoint,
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
  type GapWalkSeed,
  type GapWalkState,
  initialGapWalk,
  observeGapWalk,
  observeUtxo,
  type ScanFailureCode,
  type WalletChain,
  type WalletScan,
  type WalletWalk,
} from "@satbasis/core";
import {
  type ChainHistoryPage,
  type ChainHistoryTransaction,
  ChainQueryFailure,
  type ChainQueryPort,
  isChainQueryFailure,
} from "./chain-query";
import {
  applyFees,
  applySpends,
  emptyHistory,
  foldHistoryPage,
  historyOutpoints,
  makeAddressRows,
  makeChainAddressRows,
  makeHistoryRows,
  makeUtxoRows,
  type ObservedOutpointSpend,
  type ObservedWalletUtxo,
  outpointKey,
} from "./scan-rows";

const DEFAULT_POOL_WIDTH = 4;
const MAX_ATTEMPTS = 2;

const TRANSIENT_CODES: readonly ScanFailureCode[] = [
  "CHAIN_UPSTREAM_TIMEOUT",
  "CHAIN_UPSTREAM_UNREACHABLE",
  "CHAIN_UPSTREAM_INVALID_PAYLOAD",
];

const waitFor = (ms: number): Promise<void> =>
  new Promise((resolve) => {
    setTimeout(resolve, ms);
  });

export type ChainStateWriter = Pick<
  ChainStateRepository,
  "recordAddresses" | "recordUtxos" | "listUtxos"
>;

export type ScanWalletOptions = {
  walletId: string;
  account: DescriptorAccount;
  port: ChainQueryPort;
  repository: ChainStateWriter;
  limit?: number;
  plans?: Record<WalletChain, ChainWalkPlan>;
  wait?: (ms: number) => Promise<void>;
  onProgress?: (scan: WalletScan) => void;
};

export type WalletScanResult =
  | {
      ok: true;
      code: ScanFailureCode | null;
      scan: WalletScan;
      walk: WalletWalk;
      observedBeyond: Record<WalletChain, boolean>;
    }
  | { ok: false; code: ScanFailureCode; scan: WalletScan };

type ScanTarget = {
  chain: WalletChain;
  index: number;
  address: string;
};

type ObservedChain = {
  chain: WalletChain;
  addresses: DerivedAddress[];
  state: GapWalkState;
  code: ScanFailureCode | null;
  observedBeyond: boolean;
};

type ChainOutcome = {
  walk: ChainWalk;
  code: ScanFailureCode | null;
  committed: boolean;
  skipped: boolean;
  observedBeyond: boolean;
};

export type ChainWalkPlan =
  | { mode: "walk"; start: number; limit: number; seed: GapWalkSeed }
  | { mode: "refresh"; indices: readonly number[] }
  | { mode: "skip"; state: GapWalkState };

type ObserveChainOptions = {
  account: DescriptorAccount;
  chain: WalletChain;
  plan: ChainWalkPlan;
  query: (address: string) => Promise<ChainHistoryPage>;
  wait: (ms: number) => Promise<void>;
  onObserved: (chain: WalletChain, index: number, used: boolean) => void;
  onPage: (
    chain: WalletChain,
    index: number,
    page: readonly ChainHistoryTransaction[],
  ) => void;
  cursors: Map<string, string>;
};

type SpendObservation = {
  spends: ObservedOutpointSpend[];
  refusals: Map<string, ScanFailureCode>;
};

type FeeObservation = {
  fees: Map<string, number>;
  refusals: Map<string, ScanFailureCode>;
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

const stoppedChainWalk = (chain: WalletChain): ChainWalk =>
  completedChainWalk(chain, [], initialGapWalk(), true);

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

const paced = async <T>(
  run: () => Promise<T>,
  wait: (ms: number) => Promise<void>,
): Promise<T> => {
  let attempts = 0;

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

      attempts += 1;

      if (
        attempts < MAX_ATTEMPTS &&
        isChainQueryFailure(error) &&
        TRANSIENT_CODES.includes(error.code)
      ) {
        continue;
      }

      throw error;
    }
  }
};

const readHistory = async (
  address: string,
  query: (address: string) => Promise<ChainHistoryPage>,
  wait: (ms: number) => Promise<void>,
): Promise<ChainHistoryPage> => {
  const page = await paced(() => query(address), wait);

  if (page.hasNextPage && page.nextCursor === null) {
    throw invalidPayload();
  }

  return page;
};

const recordHistory = (
  chain: WalletChain,
  point: AddressPoint,
  page: ChainHistoryPage,
  onPage: ObserveChainOptions["onPage"],
  cursors: Map<string, string>,
): boolean => {
  const used = page.transactions.length > 0;

  if (used) {
    onPage(chain, point.index, page.transactions);

    if (page.hasNextPage && page.nextCursor !== null) {
      cursors.set(point.address, page.nextCursor);
    }
  }

  return used;
};

const paidAddresses = (
  collected: Set<string>,
  page: readonly ChainHistoryTransaction[],
): void => {
  for (const transaction of page) {
    for (const output of transaction.vout) {
      if (output.address !== null) {
        collected.add(output.address);
      }
    }
  }
};

const walksBeyond = (
  account: DescriptorAccount,
  chain: WalletChain,
  paid: ReadonlySet<string>,
  from: number,
  to: number,
): boolean => {
  for (let index = from; index < to; index += 1) {
    if (paid.has(deriveAddress(account, chain, index).address)) {
      return true;
    }
  }

  return false;
};

type ObservedRun = {
  chain: WalletChain;
  addresses: DerivedAddress[];
  state: GapWalkState;
  code: ScanFailureCode | null;
  paid: Set<string>;
};

const observeEach = async (
  {
    account,
    chain,
    query,
    wait,
    onObserved,
    onPage,
    cursors,
  }: ObserveChainOptions,
  indices: readonly number[],
  seed: GapWalkSeed,
  stopAtProof: boolean,
): Promise<ObservedRun> => {
  const addresses: DerivedAddress[] = [];
  const paid = new Set<string>();
  let state = initialGapWalk(seed);

  for (const index of indices) {
    const point = deriveAddress(account, chain, index);
    let page: ChainHistoryPage;

    try {
      page = await readHistory(point.address, query, wait);
    } catch (error) {
      return {
        chain,
        addresses,
        state,
        code: failureCodeOf(error),
        paid,
      };
    }

    paidAddresses(paid, page.transactions);
    const used = recordHistory(chain, point, page, onPage, cursors);

    addresses.push({ ...point, used });
    onObserved(chain, index, used);
    state = observeGapWalk(state, index, used);

    if (stopAtProof && state.gapProven) {
      break;
    }
  }

  return { chain, addresses, state, code: null, paid };
};

const observedRange = async (
  options: ObserveChainOptions,
  plan: { start: number; limit: number; seed: GapWalkSeed },
): Promise<ObservedChain> => {
  const run = await observeEach(
    options,
    Array.from(
      { length: plan.limit - plan.start },
      (_, offset) => plan.start + offset,
    ),
    plan.seed,
    true,
  );

  return {
    chain: run.chain,
    addresses: run.addresses,
    state: run.state,
    code: run.code,
    observedBeyond:
      run.code === null &&
      walksBeyond(
        options.account,
        run.chain,
        run.paid,
        plan.start + run.addresses.length,
        plan.limit,
      ),
  };
};

const observedRefresh = async (
  options: ObserveChainOptions,
  indices: readonly number[],
): Promise<ObservedChain> => {
  const run = await observeEach(
    options,
    [...indices].sort((left, right) => left - right),
    { highestUsedIndex: null, unusedRun: 0 },
    false,
  );

  return {
    chain: run.chain,
    addresses: run.addresses,
    state: run.state,
    code: run.code,
    observedBeyond: false,
  };
};

const observedChain = async (
  options: ObserveChainOptions,
): Promise<ObservedChain> => {
  const { plan } = options;

  if (plan.mode === "skip") {
    return {
      chain: options.chain,
      addresses: [],
      state: plan.state,
      code: null,
      observedBeyond: false,
    };
  }

  if (plan.mode === "refresh") {
    return observedRefresh(options, plan.indices);
  }

  return observedRange(options, plan);
};

const planTotal = (plan: ChainWalkPlan): number => {
  if (plan.mode === "skip") {
    return 0;
  }

  return plan.mode === "refresh"
    ? plan.indices.length
    : plan.limit - plan.start;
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

const targetKey = (target: ScanTarget): string =>
  `${target.chain}:${target.index}`;

const byChainThenVout = (
  left: ObservedWalletUtxo,
  right: ObservedWalletUtxo,
): number =>
  left.chain - right.chain ||
  left.index - right.index ||
  left.utxo.vout - right.utxo.vout;

const needsSpendObservation = (row: ChainStateUtxo): boolean =>
  row.spentBlockHeight === null || row.spentBlockHeight === undefined;

const orderedRefusals = (
  refusals: ReadonlyMap<string, ScanFailureCode>,
): ScanFailureCode[] => [...refusals.entries()].sort().map(([, code]) => code);

const observedSpends = async (
  stored: readonly ChainStateUtxo[],
  observedOutpoints: ReadonlySet<string>,
  port: ChainQueryPort,
  wait: (ms: number) => Promise<void>,
): Promise<SpendObservation> => {
  const candidates = stored.filter(
    (row) =>
      needsSpendObservation(row) && !observedOutpoints.has(outpointKey(row)),
  );
  const spends: ObservedOutpointSpend[] = [];
  const refusals = new Map<string, ScanFailureCode>();

  await runPooled(candidates, DEFAULT_POOL_WIDTH, async (row) => {
    try {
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
    } catch (error) {
      refusals.set(outpointKey(row), failureCodeOf(error));
    }
  });

  return { spends, refusals };
};

const rowsOfSpendTxid = (
  rows: readonly ChainStateUtxo[],
): Map<string, ChainStateUtxo[]> => {
  const rowsByTxid = new Map<string, ChainStateUtxo[]>();

  for (const row of rows) {
    if (row.spentByTxid === null) {
      continue;
    }

    const spending = rowsByTxid.get(row.spentByTxid) ?? [];
    spending.push(row);
    rowsByTxid.set(row.spentByTxid, spending);
  }

  return rowsByTxid;
};

const observedSpendFees = async (
  rows: readonly ChainStateUtxo[],
  port: ChainQueryPort,
  wait: (ms: number) => Promise<void>,
): Promise<FeeObservation> => {
  const fees = new Map<string, number>();
  const refusals = new Map<string, ScanFailureCode>();
  const rowsByTxid = rowsOfSpendTxid(rows);
  const txids = [...rowsByTxid.entries()]
    .filter(([, spending]) => spending.some((row) => row.spentFeeSats == null))
    .map(([txid]) => txid)
    .sort((left, right) => (left < right ? -1 : left > right ? 1 : 0));

  for (const txid of txids) {
    try {
      const answer = await paced(() => port.transaction(txid), wait);

      fees.set(txid, answer.feeSats);
    } catch (error) {
      refusals.set(txid, failureCodeOf(error));
    }
  }

  return { fees, refusals };
};

const invalidPayload = (): ChainQueryFailure =>
  new ChainQueryFailure("CHAIN_UPSTREAM_INVALID_PAYLOAD");

const walkHistoryTail = async (
  port: ChainQueryPort,
  wait: (ms: number) => Promise<void>,
  address: string,
  cursor: string,
  onPage: (page: readonly ChainHistoryTransaction[]) => void,
): Promise<void> => {
  let sent: string | undefined = cursor;

  while (true) {
    const page = await paced(() => port.history(address, sent), wait);

    if (page.transactions.length > 0) {
      onPage(page.transactions);
    }

    if (!page.hasNextPage) {
      return;
    }

    const next = page.nextCursor;

    if (next === null || next === sent) {
      throw invalidPayload();
    }

    sent = next;
  }
};

export const scanWallet = async ({
  walletId,
  account,
  port,
  repository,
  limit = DEFAULT_ADDRESS_LIMIT,
  plans,
  wait = waitFor,
  onProgress,
}: ScanWalletOptions): Promise<WalletScanResult> => {
  const scanned: Record<WalletChain, number> = { 0: 0, 1: 0 };
  const usedIndices: Record<WalletChain, number[]> = { 0: [], 1: [] };
  const chainPlans: Record<WalletChain, ChainWalkPlan> = {
    0: plans?.[0] ?? {
      mode: "walk",
      start: 0,
      limit,
      seed: { highestUsedIndex: null, unusedRun: 0 },
    },
    1: plans?.[1] ?? {
      mode: "walk",
      start: 0,
      limit,
      seed: { highestUsedIndex: null, unusedRun: 0 },
    },
  };

  const snapshot = (utxoCount: number): WalletScan => ({
    status: "scanning",
    utxoCount,
    chains: {
      external: chainScan(
        planTotal(chainPlans[0]),
        scanned[0],
        usedIndices[0].length,
        null,
      ),
      internal: chainScan(
        planTotal(chainPlans[1]),
        scanned[1],
        usedIndices[1].length,
        null,
      ),
    },
  });

  const outcomes: Record<WalletChain, ChainOutcome | null> = {
    0: null,
    1: null,
  };
  const history = emptyHistory();
  const cursors = new Map<string, string>();

  const walk = async (chain: WalletChain): Promise<void> => {
    const observed = await observedChain({
      account,
      chain,
      plan: chainPlans[chain],
      query: (address) => port.history(address),
      wait,
      onObserved: (_chain, index, used) => {
        scanned[chain] += 1;

        if (used) {
          usedIndices[chain].push(index);
        }

        onProgress?.(snapshot(0));
      },
      onPage: (_chain, _index, page) => {
        foldHistoryPage(history, page);
      },
      cursors,
    });
    const walked = completedChainWalk(
      chain,
      observed.addresses,
      observed.state,
      observed.code !== null,
    );

    if (walked.addresses.length === 0) {
      outcomes[chain] = {
        walk: walked,
        code: observed.code,
        committed: false,
        skipped: chainPlans[chain].mode === "skip",
        observedBeyond: observed.observedBeyond,
      };

      return;
    }

    try {
      await repository.recordAddresses(makeChainAddressRows(walletId, walked));
      outcomes[chain] = {
        walk: walked,
        code: observed.code,
        committed: true,
        skipped: false,
        observedBeyond: observed.observedBeyond,
      };
    } catch {
      outcomes[chain] = {
        walk: stoppedChainWalk(chain),
        code: "CHAIN_STATE_WRITE_FAILED",
        committed: false,
        skipped: false,
        observedBeyond: false,
      };
    }
  };

  await Promise.all([walk(0), walk(1)]);

  const external = outcomes[0] as ChainOutcome;
  const internal = outcomes[1] as ChainOutcome;
  const walkResult: WalletWalk = {
    external: external.walk,
    internal: internal.walk,
  };
  const codes: ScanFailureCode[] = [];

  for (const outcome of [external, internal]) {
    if (outcome.code !== null) {
      codes.push(outcome.code);
    }
  }

  const targets = usedTargets(walkResult);
  const observations: ObservedWalletUtxo[] = [];
  const targetRefusals = new Map<string, ScanFailureCode>();

  await runPooled(targets, DEFAULT_POOL_WIDTH, async (target) => {
    const refusals: ScanFailureCode[] = [];
    const cursor = cursors.get(target.address);

    if (cursor !== undefined) {
      try {
        await walkHistoryTail(port, wait, target.address, cursor, (page) => {
          foldHistoryPage(history, page);
        });
      } catch (error) {
        refusals.push(failureCodeOf(error));
      }
    }

    try {
      const utxos = await paced(() => port.utxos(target.address), wait);

      observations.push(
        ...utxos.map((utxo) => ({
          walletId,
          chain: target.chain,
          index: target.index,
          utxo,
        })),
      );
    } catch (error) {
      refusals.push(failureCodeOf(error));
    }

    const refusal = refusals[0];

    if (refusal !== undefined) {
      targetRefusals.set(targetKey(target), refusal);
    }
  });

  for (const target of targets) {
    const refusal = targetRefusals.get(targetKey(target));

    if (refusal !== undefined) {
      codes.push(refusal);
    }
  }

  observations.sort(byChainThenVout);

  const addressRows = makeAddressRows(walletId, walkResult);
  const historyRows = makeHistoryRows(walletId, addressRows, history);
  const utxoRows = makeUtxoRows(observations);
  let utxoCount = 0;
  let writeCode: ScanFailureCode | null = null;

  try {
    const stored = await repository.listUtxos(walletId);

    utxoCount = stored.length;

    const observedOutpoints = new Set([
      ...observations.map((observation) => outpointKey(observation.utxo)),
      ...historyOutpoints(history),
    ]);
    const observed = await observedSpends(
      stored,
      observedOutpoints,
      port,
      wait,
    );
    const rowsById = new Map<string, ChainStateUtxo>();

    for (const row of applySpends(stored, observed.spends)) {
      rowsById.set(row.id, row);
    }

    for (const row of [...historyRows, ...utxoRows]) {
      const storedRow = rowsById.get(row.id);

      rowsById.set(
        row.id,
        storedRow === undefined ? row : observeUtxo(storedRow, row),
      );
    }

    const observedRows = [...rowsById.values()];
    const fees = await observedSpendFees(observedRows, port, wait);

    codes.push(
      ...orderedRefusals(observed.refusals),
      ...orderedRefusals(fees.refusals),
    );

    await repository.recordUtxos(applyFees(observedRows, fees.fees));
    utxoCount = observedRows.length;
  } catch {
    writeCode = "CHAIN_STATE_WRITE_FAILED";
  }

  const code = writeCode ?? codes[0] ?? null;

  if (
    !external.committed &&
    !internal.committed &&
    !(external.skipped && internal.skipped)
  ) {
    return {
      ok: false,
      code: code ?? "CHAIN_QUERY_FAILED",
      scan: failedScan(limit),
    };
  }

  return {
    ok: true,
    code,
    scan: completedScan(walkResult, utxoCount, limit),
    walk: walkResult,
    observedBeyond: {
      0: external.observedBeyond,
      1: internal.observedBeyond,
    },
  };
};
