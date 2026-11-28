import {
  type Address,
  type ChainStateUtxo,
  DEEPER_ADDRESS_LIMIT,
  DEFAULT_ADDRESS_LIMIT,
  deriveAddress,
  deriveWalletChains,
  makeAddressId,
  type ScanFailureCode,
  type Source,
  type WalletScan,
} from "@zk-sats/core";
import { DEMO_WALLET_DESCRIPTOR } from "@zk-sats/core/fixtures";
import { describe, expect, it } from "vitest";
import {
  type ChainHistoryTransaction,
  type ChainObservedUtxo,
  ChainQueryFailure,
  type ChainQueryPort,
} from "./chain";
import type { WalletScanOutcome } from "./db";
import { runWalletScan } from "./wallet-scan-run";

const ACCOUNT = {
  descriptor: DEMO_WALLET_DESCRIPTOR,
  accountType: "nativeSegwit",
} as const;

const WALLET_ID = "wallet_run";

const WALK = deriveWalletChains(ACCOUNT);
const EXTERNAL = WALK.external.addresses;
const INTERNAL = WALK.internal.addresses;

const DEEP_EXTERNAL = deriveWalletChains(ACCOUNT, {
  usedIndices: {
    external: Array.from({ length: DEEPER_ADDRESS_LIMIT }, (_, index) => index),
  },
  limit: DEEPER_ADDRESS_LIMIT,
}).external.addresses;

const TXID = "a".repeat(64);
const EXTERNAL_ADDRESS = "bc1qw508d6qejxtdg4y5r3zarvary0c5xw7kv8f3t4";

const page = (): ChainHistoryTransaction[] => [
  {
    txid: TXID,
    blockHeight: 900_000,
    blockTime: 1_800_000_000_000,
    vin: [{ txid: "f0".repeat(32), vout: 0 }],
    vout: [{ n: 0, valueSats: 1_000, address: EXTERNAL_ADDRESS }],
  },
];

type PortOptions = {
  used?: readonly string[];
  utxos?: Record<string, readonly ChainObservedUtxo[]>;
  failAt?: readonly string[];
  failCode?: ScanFailureCode;
  refuseWithoutWait?: readonly string[];
  onFirstCall?: () => void;
};

type Call = { pass: "history" | "utxos"; address: string };

const makePort = (options: PortOptions = {}) => {
  const calls: Call[] = [];
  const used = new Set(options.used ?? []);

  const record = (pass: "history" | "utxos", address: string): void => {
    calls.push({ pass, address });

    if (calls.length === 1) {
      options.onFirstCall?.();
    }
  };

  const port: ChainQueryPort = {
    history: async (address, cursor) => {
      record("history", address);

      if (options.refuseWithoutWait?.includes(address) === true) {
        throw new ChainQueryFailure("CHAIN_RATE_LIMITED");
      }

      if (options.failAt?.includes(address) === true) {
        throw new ChainQueryFailure(
          options.failCode ?? "CHAIN_UPSTREAM_TIMEOUT",
        );
      }

      return {
        transactions: cursor === undefined && used.has(address) ? page() : [],
        nextCursor: null,
        hasNextPage: false,
      };
    },
    utxos: async (address) => {
      record("utxos", address);

      return options.utxos?.[address] ?? [];
    },
    outspend: async () => ({ spent: false }),
    transaction: async () => ({ feeSats: 0 }),
  };

  return { port, calls };
};

type ChainStateOptions = {
  previous?: readonly Address[];
  failUtxoWrite?: boolean;
  failList?: boolean;
};

const makeChainState = (options: ChainStateOptions = {}) => {
  const rows = new Map<string, Address>();
  const utxos: ChainStateUtxo[] = [];
  const removed: string[] = [];

  for (const row of options.previous ?? []) {
    rows.set(row.id, row);
  }

  return {
    rows,
    utxos,
    removed,
    store: {
      recordAddresses: async (addresses: readonly Address[]) => {
        for (const address of addresses) {
          rows.set(address.id, address);
        }
      },
      recordUtxos: async (written: readonly ChainStateUtxo[]) => {
        if (options.failUtxoWrite === true) {
          throw new Error("quota exceeded");
        }

        utxos.push(...written);
      },
      removeWalletChainState: async (walletId: string) => {
        removed.push(walletId);
        rows.clear();
        utxos.length = 0;
      },
      listAddresses: async () => {
        if (options.failList === true) {
          throw new Error("storage blocked");
        }

        return [...rows.values()];
      },
      listUtxos: async () => utxos,
    },
  };
};

type SourceOptions = {
  descriptor?: string | null;
  failRead?: boolean;
  failStamp?: boolean;
  vanishOnCompletion?: boolean;
};

const makeSources = (options: SourceOptions = {}) => {
  const stamps: WalletScanOutcome[] = [];
  const reads: string[] = [];
  let source: Source = {
    id: WALLET_ID,
    kind: "wallet",
    label: "Cold storage",
    status: "active",
    lastSyncedAt: 1_000,
    lastError: null,
    createdAt: 500,
    updatedAt: 500,
  };
  let failed = false;

  return {
    stamps,
    reads,
    current: () => source,
    store: {
      readWalletDescriptor: async (sourceId: string) => {
        reads.push(sourceId);

        if (options.failRead === true) {
          throw new Error("storage blocked");
        }

        return options.descriptor === undefined
          ? DEMO_WALLET_DESCRIPTOR
          : options.descriptor;
      },
      recordWalletScanOutcome: async (
        _sourceId: string,
        outcome: WalletScanOutcome,
      ): Promise<Source | null> => {
        if (
          options.vanishOnCompletion === true &&
          outcome.status !== "syncing"
        ) {
          return null;
        }

        stamps.push(outcome);

        if (options.failStamp === true && !failed) {
          failed = true;
          throw new Error("quota exceeded");
        }

        const lastSyncedAt =
          outcome.status === "active"
            ? Math.max(source.lastSyncedAt ?? 0, outcome.at)
            : source.lastSyncedAt;
        source = {
          ...source,
          status: outcome.status,
          lastError: outcome.lastError,
          lastSyncedAt,
          updatedAt: Math.max(source.updatedAt, outcome.at),
        };

        return source;
      },
      listWalletDescriptors: async () => [
        {
          sourceId: source.id,
          descriptor: DEMO_WALLET_DESCRIPTOR,
          createdAt: source.createdAt,
        },
      ],
    },
  };
};

const makeClock = (values: readonly number[]) => {
  let position = 0;

  return () => {
    const value = values[Math.min(position, values.length - 1)] ?? 0;
    position += 1;

    return value;
  };
};

const previousRow = (chain: 0 | 1, index: number, used = true): Address => ({
  id: makeAddressId({ walletId: WALLET_ID, chain, index }),
  walletId: WALLET_ID,
  chain,
  index,
  address: `bc1qprevious${chain}${index}`,
  derivationPath: `${chain}/${index}`,
  used,
});

const addressAt = (chain: 0 | 1, index: number): string =>
  deriveAddress(ACCOUNT, chain, index).address;

const rowsTo = (chain: 0 | 1, last: number, used = true): Address[] =>
  Array.from({ length: last + 1 }, (_, index) =>
    previousRow(chain, index, used),
  );

const queriedIndices = (calls: readonly Call[], chain: 0 | 1): number[] => {
  const byAddress = new Map<string, number>();

  for (let index = 0; index <= DEEPER_ADDRESS_LIMIT; index += 1) {
    byAddress.set(addressAt(chain, index), index);
  }

  const indices = new Set<number>();

  for (const call of calls) {
    if (call.pass !== "history") {
      continue;
    }

    const index = byAddress.get(call.address);

    if (index !== undefined) {
      indices.add(index);
    }
  }

  return [...indices].sort((left, right) => left - right);
};

const run = (
  port: ChainQueryPort,
  chainState: ReturnType<typeof makeChainState>["store"],
  sources: ReturnType<typeof makeSources>["store"],
  options: {
    deeper?: boolean;
    receipts?: (input: unknown) => Promise<number>;
    now?: () => number;
    onProgress?: (scan: WalletScan) => void;
  } = {},
) =>
  runWalletScan({
    walletId: WALLET_ID,
    deeper: options.deeper ?? false,
    port,
    chainState,
    sources,
    receipts:
      options.receipts ??
      (async (input) => {
        const { now } = input as { now: number };
        return now === 2_000 ? 2 : 0;
      }),
    currency: () => "USD",
    now: options.now ?? makeClock([1_000, 2_000]),
    onProgress: options.onProgress,
  });

describe("runWalletScan: one pipeline for a stored wallet", () => {
  it("stamps syncing before the walk and forwards its progress", async () => {
    const sources = makeSources();
    const chainState = makeChainState();
    const progress: WalletScan[] = [];
    const statuses: string[] = [];
    const { port } = makePort({
      used: [EXTERNAL[0].address],
      onFirstCall: () => {
        statuses.push(...sources.stamps.map((stamp) => stamp.status));
      },
    });

    const result = await run(port, chainState.store, sources.store, {
      onProgress: (scan) => progress.push(scan),
    });

    expect(statuses).toEqual(["syncing"]);
    expect(sources.stamps[0]).toMatchObject({
      status: "syncing",
      lastError: null,
      at: 1_000,
    });
    expect(progress.length).toBeGreaterThan(0);
    expect(progress.every((scan) => scan.status === "scanning")).toBe(true);
    expect(result.ok).toBe(true);
  });

  it("stamps the completion time and clears a previous failure", async () => {
    const sources = makeSources();
    const chainState = makeChainState();
    const { port } = makePort({ used: [EXTERNAL[0].address] });

    const result = await run(port, chainState.store, sources.store, {
      now: makeClock([1_000, 2_000]),
    });

    expect(result.ok).toBe(true);
    expect(sources.stamps.at(-1)).toMatchObject({
      status: "active",
      lastError: null,
      at: 2_000,
    });
    expect(sources.current()).toMatchObject({
      status: "active",
      lastError: null,
      lastSyncedAt: 2_000,
    });
  });

  it("runs the receipts producer and returns what it wrote", async () => {
    const sources = makeSources();
    const chainState = makeChainState();
    const { port } = makePort({ used: [EXTERNAL[0].address] });
    const receiptCalls: unknown[] = [];

    const result = await run(port, chainState.store, sources.store, {
      receipts: async (input) => {
        receiptCalls.push(input);

        return 7;
      },
    });

    expect(receiptCalls).toEqual([
      {
        sourceId: WALLET_ID,
        sourceLabel: "Cold storage",
        settlementCurrency: "USD",
        now: 2_000,
        walletSources: [
          {
            sourceId: WALLET_ID,
            descriptor: DEMO_WALLET_DESCRIPTOR,
            createdAt: 500,
          },
        ],
      },
    ]);
    expect(result.ok && result.receipts).toBe(7);
  });

  it("reports a receipts refusal while keeping the wallet and its chain state", async () => {
    const sources = makeSources();
    const chainState = makeChainState();
    const { port } = makePort({ used: [EXTERNAL[0].address] });

    const result = await run(port, chainState.store, sources.store, {
      receipts: async () => {
        throw new Error("quota exceeded");
      },
    });

    expect(result).toMatchObject({
      ok: false,
      reason: "receipts",
      source: { status: "active" },
    });
    expect(chainState.removed).toEqual([]);
    expect(chainState.rows.size).toBeGreaterThan(0);
    expect(sources.current().status).toBe("active");
  });

  it.each([
    "CHAIN_UPSTREAM_ERROR",
    "CHAIN_UPSTREAM_TIMEOUT",
    "CHAIN_UPSTREAM_INVALID_PAYLOAD",
  ] as const)(
    "records %s as a failed scan when both chains' first address is refused",
    async (code) => {
      const sources = makeSources();
      const chainState = makeChainState();
      const { port } = makePort({
        failAt: [EXTERNAL[0].address, INTERNAL[0].address],
        failCode: code,
      });

      const result = await run(port, chainState.store, sources.store);

      expect(result).toMatchObject({ ok: false, reason: "scan", code });
      expect(sources.stamps.at(-1)).toMatchObject({
        status: "error",
        lastError: code,
        at: 2_000,
      });
      expect(sources.current()).toMatchObject({
        status: "error",
        lastError: code,
        lastSyncedAt: 1_000,
      });
      expect(chainState.rows.size).toBe(0);
      expect(chainState.removed).toEqual([]);
    },
  );

  it("C7 — runs the receipts pass for the outputs a partial walk observed", async () => {
    const sources = makeSources();
    const chainState = makeChainState();
    const { port } = makePort({
      used: [EXTERNAL[0].address],
      failAt: [EXTERNAL[5].address],
      failCode: "CHAIN_HISTORY_LIMIT_EXCEEDED",
    });
    const receiptCalls: unknown[] = [];

    const result = await run(port, chainState.store, sources.store, {
      receipts: async (input) => {
        receiptCalls.push(input);
        return 1;
      },
    });

    expect(result.ok && result.receipts).toBe(1);
    expect(receiptCalls).toHaveLength(1);
    expect(result.ok && result.scan.chains.external.usedAddresses).toBe(1);
  });

  it("records active with a refused address and a stamped time", async () => {
    const sources = makeSources();
    const chainState = makeChainState();
    const { port } = makePort({
      used: [EXTERNAL[0].address],
      failAt: [EXTERNAL[5].address],
      failCode: "CHAIN_HISTORY_LIMIT_EXCEEDED",
    });

    const result = await run(port, chainState.store, sources.store);

    expect(result.ok).toBe(true);
    expect(result.ok && result.scan.chains.external.boundaryState).toBe(
      "inconclusive",
    );
    expect(sources.stamps.at(-1)).toMatchObject({
      status: "active",
      lastError: "CHAIN_HISTORY_LIMIT_EXCEEDED",
      at: 2_000,
    });
    expect(sources.current()).toMatchObject({
      status: "active",
      lastError: "CHAIN_HISTORY_LIMIT_EXCEEDED",
      lastSyncedAt: 2_000,
    });
    expect(chainState.rows.size).toBeGreaterThan(0);
    expect(chainState.removed).toEqual([]);
  });

  it("records a failed utxo write as active with its code and a stamped time", async () => {
    const sources = makeSources();
    const chainState = makeChainState({ failUtxoWrite: true });
    const { port } = makePort({ used: [EXTERNAL[0].address] });

    const result = await run(port, chainState.store, sources.store);

    expect(result.ok).toBe(true);
    expect(chainState.rows.size).toBeGreaterThan(0);
    expect(sources.stamps.at(-1)).toMatchObject({
      status: "active",
      lastError: "CHAIN_STATE_WRITE_FAILED",
      at: 2_000,
    });
    expect(sources.current()).toMatchObject({
      status: "active",
      lastSyncedAt: 2_000,
    });
    expect(chainState.removed).toEqual([]);
  });

  it("records a refusal without a usable wait as a failed scan", async () => {
    const sources = makeSources();
    const chainState = makeChainState();
    const { port } = makePort({
      refuseWithoutWait: [EXTERNAL[0].address, INTERNAL[0].address],
    });

    const result = await run(port, chainState.store, sources.store);

    expect(result).toMatchObject({
      ok: false,
      reason: "scan",
      code: "CHAIN_RATE_LIMITED",
    });
    expect(chainState.removed).toEqual([]);
  });

  it("reports a wallet whose descriptor cannot be read as unavailable", async () => {
    const sources = makeSources({ descriptor: null });
    const chainState = makeChainState();
    const { port, calls } = makePort();

    const result = await run(port, chainState.store, sources.store);

    expect(result).toEqual({ ok: false, reason: "unavailable" });
    expect(calls).toEqual([]);
    expect(sources.stamps).toEqual([]);
  });

  it("reports an unreadable descriptor store as unavailable", async () => {
    const sources = makeSources({ failRead: true });
    const chainState = makeChainState();
    const { port, calls } = makePort();

    const result = await run(port, chainState.store, sources.store);

    expect(result).toEqual({ ok: false, reason: "unavailable" });
    expect(calls).toEqual([]);
    expect(sources.stamps).toEqual([]);
  });

  it("reports an invalid stored descriptor as unavailable", async () => {
    const sources = makeSources({ descriptor: "not an extended key" });
    const chainState = makeChainState();
    const { port, calls } = makePort();

    const result = await run(port, chainState.store, sources.store);

    expect(result).toEqual({ ok: false, reason: "unavailable" });
    expect(calls).toEqual([]);
    expect(sources.stamps).toEqual([]);
  });

  it("reports an unreadable previous range as unavailable before walking", async () => {
    const sources = makeSources();
    const chainState = makeChainState({ failList: true });
    const { port, calls } = makePort();

    const result = await run(port, chainState.store, sources.store, {
      deeper: true,
    });

    expect(result).toEqual({ ok: false, reason: "unavailable" });
    expect(calls).toEqual([]);
    expect(sources.stamps).toEqual([]);
  });

  it("reports a wallet removed mid-scan as unavailable", async () => {
    const sources = makeSources({ vanishOnCompletion: true });
    const chainState = makeChainState();
    const { port, calls } = makePort({ used: [EXTERNAL[0].address] });

    const result = await run(port, chainState.store, sources.store);

    expect(result).toEqual({ ok: false, reason: "unavailable" });
    expect(calls.length).toBeGreaterThan(0);
    expect(sources.stamps.map((stamp) => stamp.status)).toEqual(["syncing"]);
  });

  it("discards the wallet when the outcome cannot be stamped", async () => {
    const sources = makeSources({ failStamp: true });
    const chainState = makeChainState();
    const { port, calls } = makePort();

    const result = await run(port, chainState.store, sources.store);

    expect(result).toEqual({ ok: false, reason: "unavailable" });
    expect(calls).toEqual([]);
  });

  it("reads the descriptor by id and never carries it onward", async () => {
    const sources = makeSources();
    const chainState = makeChainState();
    const progress: WalletScan[] = [];
    const { port } = makePort({ used: [EXTERNAL[0].address] });

    const result = await run(port, chainState.store, sources.store, {
      onProgress: (scan) => progress.push(scan),
    });

    expect(sources.reads).toEqual([WALLET_ID]);
    expect(JSON.stringify(result)).not.toContain(DEMO_WALLET_DESCRIPTOR);
    expect(JSON.stringify(progress)).not.toContain(DEMO_WALLET_DESCRIPTOR);
  });
});

describe("runWalletScan: the deeper answer", () => {
  it("answers that no further address was in use when the gap was proven", async () => {
    const sources = makeSources();
    const chainState = makeChainState({
      previous: [previousRow(0, 19), previousRow(1, 19)],
    });
    const { port } = makePort({ used: [EXTERNAL[0].address] });

    const result = await run(port, chainState.store, sources.store, {
      deeper: true,
    });

    expect(result.ok).toBe(true);
    expect(result.ok && result.deeper).toEqual({
      chains: {
        external: {
          chain: 0,
          boundaryState: "complete",
          scannedAddresses: 21,
          usedAddresses: 1,
          previousHighestIndex: 19,
          usedBeyondPrevious: false,
        },
        internal: {
          chain: 1,
          boundaryState: "complete",
          scannedAddresses: 20,
          usedAddresses: 0,
          previousHighestIndex: 19,
          usedBeyondPrevious: false,
        },
      },
      addresses: 41,
      outputs: 0,
      receipts: 2,
    });
  });

  it("answers that further addresses were in use at the raised limit", async () => {
    const sources = makeSources();
    const chainState = makeChainState({
      previous: [previousRow(0, 19), previousRow(1, 19)],
    });
    const { port } = makePort({
      used: DEEP_EXTERNAL.map((address) => address.address),
    });

    const result = await run(port, chainState.store, sources.store, {
      deeper: true,
    });

    expect(result.ok && result.deeper?.chains.external).toEqual({
      chain: 0,
      boundaryState: "limitReachedBoundaryUsed",
      scannedAddresses: DEEPER_ADDRESS_LIMIT,
      usedAddresses: DEEPER_ADDRESS_LIMIT,
      previousHighestIndex: 19,
      usedBeyondPrevious: true,
    });
    expect(result.ok && result.deeper?.addresses).toBe(
      DEEPER_ADDRESS_LIMIT + 20,
    );
  });

  it("answers a limit reached on an unused boundary without denying funds beyond it", async () => {
    const sources = makeSources();
    const chainState = makeChainState({
      previous: [previousRow(0, 19), previousRow(1, 19)],
    });
    const { port } = makePort({
      used: DEEP_EXTERNAL.slice(0, 81).map((address) => address.address),
    });

    const result = await run(port, chainState.store, sources.store, {
      deeper: true,
    });

    expect(result.ok && result.deeper?.chains.external).toMatchObject({
      boundaryState: "limitReachedBoundaryUnused",
      scannedAddresses: DEEPER_ADDRESS_LIMIT,
      usedAddresses: 81,
      usedBeyondPrevious: true,
    });
  });

  it("uses the same limit on a second deeper scan and reports the same answer", async () => {
    const sources = makeSources();
    const chainState = makeChainState({
      previous: [previousRow(0, 19), previousRow(1, 19)],
    });
    const used = DEEP_EXTERNAL.map((address) => address.address);
    const first = makePort({ used });
    const firstResult = await run(first.port, chainState.store, sources.store, {
      deeper: true,
    });

    const second = makePort({ used });
    const secondResult = await run(
      second.port,
      chainState.store,
      sources.store,
      { deeper: true },
    );

    expect(firstResult.ok && firstResult.deeper?.chains.external).toMatchObject(
      {
        boundaryState: "limitReachedBoundaryUsed",
        previousHighestIndex: 19,
      },
    );
    expect(secondResult.ok && secondResult.deeper?.chains.external).toEqual({
      chain: 0,
      boundaryState: "limitReachedBoundaryUsed",
      scannedAddresses: DEEPER_ADDRESS_LIMIT,
      usedAddresses: DEEPER_ADDRESS_LIMIT,
      previousHighestIndex: DEEPER_ADDRESS_LIMIT - 1,
      usedBeyondPrevious: false,
    });
  });

  it("does not answer for a walk that is not a deeper scan", async () => {
    const sources = makeSources();
    const chainState = makeChainState();
    const { port } = makePort({ used: [EXTERNAL[0].address] });

    const result = await run(port, chainState.store, sources.store);

    expect(result.ok && result.deeper).toBeNull();
  });

  it("writes the receipts a deeper scan's new outputs produce", async () => {
    const sources = makeSources();
    const chainState = makeChainState();
    const holding = EXTERNAL[0].address;
    const { port } = makePort({
      used: [holding],
      utxos: {
        [holding]: [
          {
            txid: TXID,
            vout: 0,
            valueSats: 135_000,
            blockHeight: 800_000,
            blockTime: 1_700_000_000_000,
          },
        ],
      },
    });
    const receiptCalls: unknown[] = [];

    const result = await run(port, chainState.store, sources.store, {
      deeper: true,
      receipts: async (input) => {
        receiptCalls.push(input);

        return 1;
      },
    });

    expect(receiptCalls).toHaveLength(1);
    expect(result.ok && result.deeper?.receipts).toBe(1);
    expect(result.ok && result.deeper?.outputs).toBe(1);
    expect(chainState.utxos).toHaveLength(1);
    expect(INTERNAL).toHaveLength(20);
  });
});

describe("runWalletScan: the depth a sync walks", () => {
  it("C1 — walks the depth the wallet is stored to and stores a receive beyond the default limit", async () => {
    const sources = makeSources();
    const chainState = makeChainState({
      previous: [...rowsTo(0, 39), ...rowsTo(1, 19)],
    });
    const late = addressAt(0, 21);
    const { port, calls } = makePort({
      used: [addressAt(0, 19), late],
      utxos: {
        [late]: [
          {
            txid: TXID,
            vout: 0,
            valueSats: 25_000,
            blockHeight: 900_000,
            blockTime: 1_800_000_000_000,
          },
        ],
      },
    });

    const result = await run(port, chainState.store, sources.store);

    expect(result.ok && result.scan.chains.external.gapLimit).toBe(40);
    expect(queriedIndices(calls, 0)).toHaveLength(40);
    expect(queriedIndices(calls, 0).at(-1)).toBe(39);
    expect(chainState.utxos).toContainEqual(
      expect.objectContaining({
        addressId: makeAddressId({ walletId: WALLET_ID, chain: 0, index: 21 }),
        txid: TXID,
        valueSats: 25_000,
      }),
    );
  });

  it("C2 — walks the whole stored range at the deeper scan's limit", async () => {
    const sources = makeSources();
    const chainState = makeChainState({
      previous: [...rowsTo(0, 99), ...rowsTo(1, 99)],
    });
    const late = addressAt(0, 60);
    const { port, calls } = makePort({
      used: Array.from({ length: 80 }, (_, index) => addressAt(0, index)),
      utxos: {
        [late]: [
          {
            txid: TXID,
            vout: 0,
            valueSats: 25_000,
            blockHeight: 900_000,
            blockTime: 1_800_000_000_000,
          },
        ],
      },
    });

    const result = await run(port, chainState.store, sources.store);

    expect(result.ok && result.scan.chains.external.gapLimit).toBe(
      DEEPER_ADDRESS_LIMIT,
    );
    expect(queriedIndices(calls, 0)).toHaveLength(DEEPER_ADDRESS_LIMIT);
    expect(queriedIndices(calls, 0).at(-1)).toBe(DEEPER_ADDRESS_LIMIT - 1);
    expect(chainState.utxos).toContainEqual(
      expect.objectContaining({
        addressId: makeAddressId({ walletId: WALLET_ID, chain: 0, index: 60 }),
        valueSats: 25_000,
      }),
    );
  });

  it.each([
    { label: "no stored rows", previous: [] as Address[] },
    {
      label: "20 stored addresses",
      previous: [...rowsTo(0, 19), ...rowsTo(1, 19)],
    },
  ])("C3 — syncs at the default limit with $label", async ({ previous }) => {
    const sources = makeSources();
    const chainState = makeChainState({ previous });
    const { port, calls } = makePort({ used: [addressAt(0, 19)] });

    const result = await run(port, chainState.store, sources.store);

    expect(result.ok && result.scan.chains.external.gapLimit).toBe(
      DEFAULT_ADDRESS_LIMIT,
    );
    expect(queriedIndices(calls, 0)).toEqual(
      Array.from({ length: DEFAULT_ADDRESS_LIMIT }, (_, index) => index),
    );
    expect(
      [...chainState.rows.values()].filter((row) => row.chain === 1),
    ).toHaveLength(DEFAULT_ADDRESS_LIMIT);
  });

  it("C4 — never walks past the deeper scan's limit, whatever the store holds", async () => {
    const sources = makeSources();
    const chainState = makeChainState({
      previous: [...rowsTo(0, 150), ...rowsTo(1, 150)],
    });
    const { port, calls } = makePort({
      used: Array.from({ length: DEEPER_ADDRESS_LIMIT }, (_, index) =>
        addressAt(0, index),
      ),
    });

    const result = await run(port, chainState.store, sources.store);

    expect(result.ok && result.scan.chains.external.gapLimit).toBe(
      DEEPER_ADDRESS_LIMIT,
    );
    expect(queriedIndices(calls, 0)).toHaveLength(DEEPER_ADDRESS_LIMIT);
    expect(queriedIndices(calls, 0).at(-1)).toBe(DEEPER_ADDRESS_LIMIT - 1);
  });

  it("C5 — one limit serves both chains, taken from the deeper of the two", async () => {
    const sources = makeSources();
    const chainState = makeChainState({
      previous: [...rowsTo(0, 5), ...rowsTo(1, 39)],
    });
    const spread = [0, 10, 20, 30];
    const { port, calls } = makePort({
      used: [
        ...spread.map((index) => addressAt(0, index)),
        ...spread.map((index) => addressAt(1, index)),
      ],
    });

    const result = await run(port, chainState.store, sources.store);

    expect(result.ok && result.scan.chains.external.gapLimit).toBe(40);
    expect(queriedIndices(calls, 0).at(-1)).toBe(39);
    expect(queriedIndices(calls, 1).at(-1)).toBe(39);
  });

  it("C6 — reads the stored rows on every run and refuses a sync whose read throws", async () => {
    const sources = makeSources();
    const chainState = makeChainState({ failList: true });
    const { port, calls } = makePort();

    const result = await run(port, chainState.store, sources.store);

    expect(result).toEqual({ ok: false, reason: "unavailable" });
    expect(calls).toEqual([]);
    expect(sources.stamps).toEqual([]);
  });

  it("C7 — stamps the completion of a sync that covered the stored depth", async () => {
    const sources = makeSources();
    const chainState = makeChainState({
      previous: [...rowsTo(0, 39), ...rowsTo(1, 19)],
    });
    const { port } = makePort({ used: [addressAt(0, 19)] });

    const result = await run(port, chainState.store, sources.store);

    expect(result.ok).toBe(true);
    expect(sources.stamps.at(-1)).toMatchObject({
      status: "active",
      lastError: null,
      at: 2_000,
    });
    expect(sources.current()).toMatchObject({
      status: "active",
      lastSyncedAt: 2_000,
    });
  });

  it("C7 — records a failed sync's code and leaves its freshness alone", async () => {
    const sources = makeSources();
    const chainState = makeChainState({
      previous: [...rowsTo(0, 39), ...rowsTo(1, 19)],
    });
    const { port } = makePort({
      failAt: [EXTERNAL[0].address, INTERNAL[0].address],
    });

    const result = await run(port, chainState.store, sources.store);

    expect(result).toMatchObject({
      ok: false,
      reason: "scan",
      code: "CHAIN_UPSTREAM_TIMEOUT",
    });
    expect(sources.current()).toMatchObject({
      status: "error",
      lastError: "CHAIN_UPSTREAM_TIMEOUT",
      lastSyncedAt: 1_000,
    });
  });
});
