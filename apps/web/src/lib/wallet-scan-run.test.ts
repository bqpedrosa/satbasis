import {
  type Address,
  type ChainStateUtxo,
  DEFAULT_ADDRESS_LIMIT,
  deriveAddress,
  deriveWalletChains,
  EXTENSION_BATCH_SIZE,
  makeAddressId,
  type ScanFailureCode,
  type ScriptType,
  type Source,
  type WalletCoverage,
  type WalletScan,
} from "@satbasis/core";
import {
  DEMO_BIP44_XPUB_DESCRIPTOR,
  DEMO_BIP86_XPUB_DESCRIPTOR,
  DEMO_WALLET_DESCRIPTOR,
} from "@satbasis/core/fixtures";
import { describe, expect, it, vi } from "vitest";
import {
  type ChainHistoryTransaction,
  type ChainObservedUtxo,
  ChainQueryFailure,
  type ChainQueryPort,
} from "./chain";
import type { WalletScanOutcome } from "./db";
import { runWalletScan } from "./wallet-scan-run";

vi.mock("./valuation-currency", () => ({
  readValuationCurrency: async () => "EUR",
}));

const ACCOUNT = {
  descriptor: DEMO_WALLET_DESCRIPTOR,
  accountType: "nativeSegwit",
} as const;

const LEGACY_ACCOUNT = {
  descriptor: DEMO_BIP44_XPUB_DESCRIPTOR,
  accountType: "legacy",
} as const;

const TAPROOT_ACCOUNT = {
  descriptor: DEMO_BIP86_XPUB_DESCRIPTOR,
  accountType: "taproot",
} as const;

const WALLET_ID = "wallet_run";

const WALK = deriveWalletChains(ACCOUNT);
const EXTERNAL = WALK.external.addresses;
const INTERNAL = WALK.internal.addresses;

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
  failCoverageWrite?: boolean;
  failList?: boolean;
};

const makeChainState = (options: ChainStateOptions = {}) => {
  const rows = new Map<string, Address>();
  const utxos: ChainStateUtxo[] = [];
  const removed: string[] = [];
  const coverage: WalletCoverage[] = [];
  let writes = 0;

  for (const row of options.previous ?? []) {
    rows.set(row.id, row);
  }

  return {
    rows,
    utxos,
    removed,
    coverage,
    writes: () => writes,
    store: {
      recordAddresses: async (addresses: readonly Address[]) => {
        writes += 1;

        for (const address of addresses) {
          rows.set(address.id, address);
        }
      },
      recordCoverage: async (written: readonly WalletCoverage[]) => {
        if (options.failCoverageWrite === true) {
          throw new Error("quota exceeded");
        }

        coverage.push(...written);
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
  scriptType?: ScriptType;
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

        const descriptor =
          options.descriptor === undefined
            ? DEMO_WALLET_DESCRIPTOR
            : options.descriptor;

        return descriptor === null
          ? null
          : {
              sourceId,
              descriptor,
              createdAt: source.createdAt,
              scriptType: options.scriptType ?? "p2wpkh",
            };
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
          scriptType: "p2wpkh" as const,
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

const storedRows = (
  chain: 0 | 1,
  depth: number,
  used: readonly number[],
): Address[] => {
  const usedIndices = new Set(used);

  return Array.from({ length: depth }, (_, index) =>
    previousRow(chain, index, usedIndices.has(index)),
  );
};

const INDEX_MAPS = new Map<0 | 1, Map<string, number>>();

const indexMapFor = (chain: 0 | 1): Map<string, number> => {
  const cached = INDEX_MAPS.get(chain);

  if (cached !== undefined) {
    return cached;
  }

  const byAddress = new Map<string, number>();

  for (let index = 0; index <= 1_000; index += 1) {
    byAddress.set(addressAt(chain, index), index);
  }

  INDEX_MAPS.set(chain, byAddress);

  return byAddress;
};

const queriedIndices = (calls: readonly Call[], chain: 0 | 1): number[] => {
  const byAddress = indexMapFor(chain);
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
    extend?: boolean;
    receipts?: (input: unknown) => Promise<number>;
    now?: () => number;
    onProgress?: (scan: WalletScan) => void;
  } = {},
) =>
  runWalletScan({
    walletId: WALLET_ID,
    extend: options.extend ?? false,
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
  it("stamps the receipts it writes in the log's currency", async () => {
    const sources = makeSources();
    const chainState = makeChainState();
    const seen: unknown[] = [];
    const { port } = makePort({ used: [EXTERNAL[0].address] });

    await runWalletScan({
      walletId: WALLET_ID,
      extend: false,
      port,
      chainState: chainState.store,
      sources: sources.store,
      receipts: async (input) => {
        seen.push(input);
        return 0;
      },
      now: makeClock([1_000, 2_000]),
    });

    expect(seen).toHaveLength(1);
    expect(seen[0]).toMatchObject({ settlementCurrency: "EUR" });
  });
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
            scriptType: "p2wpkh",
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
      extend: true,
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

  it("reads a stored legacy script type and walks its p2pkh addresses", async () => {
    const sources = makeSources({
      descriptor: DEMO_BIP44_XPUB_DESCRIPTOR,
      scriptType: "p2pkh",
    });
    const chainState = makeChainState();
    const legacyFirst = deriveAddress(LEGACY_ACCOUNT, 0, 0).address;
    const { port, calls } = makePort({ used: [legacyFirst] });

    const first = await run(port, chainState.store, sources.store);

    expect(first.ok).toBe(true);
    expect(calls.some((call) => call.address === legacyFirst)).toBe(true);
    expect(calls.some((call) => call.address === EXTERNAL[0].address)).toBe(
      false,
    );
    expect(
      [...chainState.rows.values()].find(
        (row) => row.chain === 0 && row.index === 0,
      )?.address,
    ).toBe(legacyFirst);
    expect(legacyFirst.startsWith("1")).toBe(true);

    const secondPort = makePort({ used: [legacyFirst] });
    const second = await run(secondPort.port, chainState.store, sources.store);

    expect(second.ok).toBe(true);
    expect(secondPort.calls.some((call) => call.address === legacyFirst)).toBe(
      true,
    );
    expect(
      secondPort.calls.some((call) => call.address === EXTERNAL[0].address),
    ).toBe(false);
  });

  it("reads a stored taproot script type and walks its bc1p addresses", async () => {
    const sources = makeSources({
      descriptor: DEMO_BIP86_XPUB_DESCRIPTOR,
      scriptType: "p2tr",
    });
    const chainState = makeChainState();
    const taprootFirst = deriveAddress(TAPROOT_ACCOUNT, 0, 0).address;
    const taprootFirstInternal = deriveAddress(TAPROOT_ACCOUNT, 1, 0).address;
    const { port, calls } = makePort({ used: [taprootFirst] });

    expect(taprootFirst.startsWith("bc1p")).toBe(true);
    expect(taprootFirstInternal.startsWith("bc1p")).toBe(true);

    const first = await run(port, chainState.store, sources.store);

    expect(first.ok).toBe(true);
    expect(calls.some((call) => call.address === taprootFirst)).toBe(true);
    expect(calls.some((call) => call.address === EXTERNAL[0].address)).toBe(
      false,
    );
    expect(
      [...chainState.rows.values()].find(
        (row) => row.chain === 0 && row.index === 0,
      )?.address,
    ).toBe(taprootFirst);
    expect(
      [...chainState.rows.values()].find(
        (row) => row.chain === 1 && row.index === 0,
      )?.address,
    ).toBe(taprootFirstInternal);
    expect(
      [...chainState.rows.values()].every((row) =>
        row.address.startsWith("bc1p"),
      ),
    ).toBe(true);

    const refreshPort = makePort({ used: [taprootFirst] });
    const refreshed = await run(
      refreshPort.port,
      chainState.store,
      sources.store,
    );

    expect(refreshed.ok).toBe(true);
    expect(refreshPort.calls.length).toBeGreaterThan(0);
    expect(
      refreshPort.calls.every((call) => call.address.startsWith("bc1p")),
    ).toBe(true);
    expect(
      refreshPort.calls.some((call) => call.address === taprootFirst),
    ).toBe(true);

    const taprootRow = (chain: 0 | 1, index: number): Address => ({
      id: makeAddressId({ walletId: WALLET_ID, chain, index }),
      walletId: WALLET_ID,
      chain,
      index,
      address: deriveAddress(TAPROOT_ACCOUNT, chain, index).address,
      derivationPath: `${chain}/${index}`,
      used: index === 19,
    });
    const extensionState = makeChainState({
      previous: [
        ...Array.from({ length: 20 }, (_, index) => taprootRow(0, index)),
        ...Array.from({ length: 20 }, (_, index) => taprootRow(1, index)),
      ],
    });
    const extensionPort = makePort();
    const extended = await run(
      extensionPort.port,
      extensionState.store,
      sources.store,
      { extend: true },
    );

    expect(extended.ok).toBe(true);
    expect(extensionPort.calls.length).toBeGreaterThan(0);
    expect(
      extensionPort.calls.every((call) => call.address.startsWith("bc1p")),
    ).toBe(true);
    expect(
      extensionPort.calls.some(
        (call) =>
          call.address === deriveAddress(TAPROOT_ACCOUNT, 0, 20).address,
      ),
    ).toBe(true);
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

describe("runWalletScan: the extension answer", () => {
  it("answers that no further address was in use when the gap was proven", async () => {
    const sources = makeSources();
    const chainState = makeChainState({
      previous: [previousRow(0, 19), previousRow(1, 19)],
    });
    const { port, calls } = makePort();

    const result = await run(port, chainState.store, sources.store, {
      extend: true,
    });

    expect(result.ok && result.extension).toEqual({
      chains: {
        external: {
          chain: 0,
          boundaryState: "complete",
          scannedAddresses: 20,
          usedAddresses: 0,
          walkedTo: 40,
          previousHighestIndex: 19,
          usedBeyondPrevious: false,
          observedBeyond: false,
        },
        internal: {
          chain: 1,
          boundaryState: "complete",
          scannedAddresses: 20,
          usedAddresses: 0,
          walkedTo: 40,
          previousHighestIndex: 19,
          usedBeyondPrevious: false,
          observedBeyond: false,
        },
      },
      addresses: 40,
      outputs: 0,
      receipts: 2,
    });
    expect(queriedIndices(calls, 0)).toEqual(
      Array.from({ length: DEFAULT_ADDRESS_LIMIT }, (_, index) => 20 + index),
    );
  });

  it("answers that further addresses were in use at the end of the batch", async () => {
    const sources = makeSources();
    const chainState = makeChainState({
      previous: [previousRow(0, 19), previousRow(1, 19)],
    });
    const { port } = makePort({
      used: Array.from({ length: 120 }, (_, index) => addressAt(0, index)),
    });

    const result = await run(port, chainState.store, sources.store, {
      extend: true,
    });

    expect(result.ok && result.extension?.chains.external).toEqual({
      chain: 0,
      boundaryState: "limitReachedBoundaryUsed",
      scannedAddresses: EXTENSION_BATCH_SIZE,
      usedAddresses: EXTENSION_BATCH_SIZE,
      walkedTo: 120,
      previousHighestIndex: 19,
      usedBeyondPrevious: true,
      observedBeyond: false,
    });
    expect(result.ok && result.extension?.addresses).toBe(
      EXTENSION_BATCH_SIZE + 20,
    );
  });

  it("answers a batch that ended on an unused boundary without denying funds beyond it", async () => {
    const sources = makeSources();
    const chainState = makeChainState({
      previous: [previousRow(0, 19), previousRow(1, 19)],
    });
    const { port } = makePort({
      used: Array.from({ length: 81 }, (_, index) => addressAt(0, 20 + index)),
    });

    const result = await run(port, chainState.store, sources.store, {
      extend: true,
    });

    expect(result.ok && result.extension?.chains.external).toMatchObject({
      boundaryState: "limitReachedBoundaryUnused",
      scannedAddresses: EXTENSION_BATCH_SIZE,
      usedAddresses: 81,
      walkedTo: 120,
      usedBeyondPrevious: true,
    });
  });

  it("continues from the depth the last press reached, never re-querying it", async () => {
    const sources = makeSources();
    const chainState = makeChainState({
      previous: [previousRow(0, 19), previousRow(1, 19)],
    });
    const used = Array.from({ length: 120 }, (_, index) => addressAt(0, index));
    const first = await run(
      makePort({ used }).port,
      chainState.store,
      sources.store,
      {
        extend: true,
      },
    );
    const secondPort = makePort({ used });
    const second = await run(secondPort.port, chainState.store, sources.store, {
      extend: true,
    });

    expect(first.ok && first.extension?.chains.external.walkedTo).toBe(120);
    expect(second.ok && second.extension?.chains.external).toEqual({
      chain: 0,
      boundaryState: "complete",
      scannedAddresses: 20,
      usedAddresses: 0,
      walkedTo: 140,
      previousHighestIndex: 119,
      usedBeyondPrevious: false,
      observedBeyond: false,
    });
    expect(
      queriedIndices(secondPort.calls, 0).every((index) => index >= 120),
    ).toBe(true);
    expect(
      second.ok && second.extension?.chains.internal.scannedAddresses,
    ).toBe(0);
  });

  it("does not answer for a walk that is not an extension", async () => {
    const sources = makeSources();
    const chainState = makeChainState();
    const { port } = makePort({ used: [EXTERNAL[0].address] });

    const result = await run(port, chainState.store, sources.store);

    expect(result.ok && result.extension).toBeNull();
  });

  it("writes the receipts an extension's new outputs produce", async () => {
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
      extend: true,
      receipts: async (input) => {
        receiptCalls.push(input);

        return 1;
      },
    });

    expect(receiptCalls).toHaveLength(1);
    expect(result.ok && result.extension?.receipts).toBe(1);
    expect(result.ok && result.extension?.outputs).toBe(1);
    expect(chainState.utxos).toHaveLength(1);
  });
});

describe("runWalletScan: the refresh set a sync re-queries", () => {
  it("C4 — costs usage, not depth: a 600-deep wallet with 12 used and no holes queries 32 addresses", async () => {
    const sources = makeSources();
    const chainState = makeChainState({
      previous: [
        ...storedRows(0, 600, [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11]),
        ...storedRows(1, 20, []),
      ],
    });
    const { port, calls } = makePort({
      used: Array.from({ length: 12 }, (_, index) => addressAt(0, index)),
    });

    const result = await run(port, chainState.store, sources.store);

    const queried = queriedIndices(calls, 0);

    expect(queried).toHaveLength(32);
    expect(queried.at(-1)).toBe(31);
    expect(queried.some((index) => index > 31)).toBe(false);
    expect(result.ok && result.scan.chains.external.scannedAddresses).toBe(32);
  });

  it("re-queries the holes below the highest used and the twenty after it", async () => {
    const sources = makeSources();
    const chainState = makeChainState({
      previous: [...storedRows(0, 600, [0, 90]), ...storedRows(1, 20, [])],
    });
    const { port, calls } = makePort({
      used: [addressAt(0, 0), addressAt(0, 90)],
    });

    await run(port, chainState.store, sources.store);

    const queried = queriedIndices(calls, 0);

    expect(queried).toHaveLength(111);
    expect(queried).toContain(1);
    expect(queried).toContain(89);
    expect(queried.at(-1)).toBe(110);
    expect(queried).not.toContain(111);
    expect(queried).not.toContain(599);
  });

  it("re-queries a proven chain's refresh set and offers it no press", async () => {
    const sources = makeSources();
    const chainState = makeChainState({
      previous: [...storedRows(0, 40, [0, 1, 2]), ...storedRows(1, 40, [])],
    });
    const { port, calls } = makePort({
      used: [addressAt(0, 0), addressAt(0, 1), addressAt(0, 2)],
    });

    const result = await run(port, chainState.store, sources.store);

    const queried = queriedIndices(calls, 0);

    expect(queried).toEqual(Array.from({ length: 23 }, (_, index) => index));
    expect(queriedIndices(calls, 1)).toHaveLength(DEFAULT_ADDRESS_LIMIT);
    expect(result.ok && result.scan.chains.external.boundaryState).toBe(
      "complete",
    );
    expect(chainState.coverage).toEqual([]);
  });

  it("runs the tail past the stored depth so a shallow wallet can prove its gap", async () => {
    const sources = makeSources();
    const chainState = makeChainState({
      previous: [...storedRows(0, 20, [5]), ...storedRows(1, 20, [])],
    });
    const { port, calls } = makePort({ used: [addressAt(0, 5)] });

    const result = await run(port, chainState.store, sources.store);

    expect(queriedIndices(calls, 0)).toEqual(
      Array.from({ length: 26 }, (_, index) => index),
    );
    expect(result.ok && result.scan.chains.external.boundaryState).toBe(
      "complete",
    );
  });

  it("dates no coverage for a sync that stays inside a proven range", async () => {
    const sources = makeSources();
    const chainState = makeChainState({
      previous: [...storedRows(0, 40, [0]), ...storedRows(1, 40, [])],
    });
    const { port } = makePort({ used: [addressAt(0, 0)] });

    await run(port, chainState.store, sources.store);

    expect(chainState.coverage).toEqual([]);
  });

  it("dates the coverage when a press grows a chain past its stored depth", async () => {
    const sources = makeSources();
    const chainState = makeChainState({
      previous: [...storedRows(0, 20, [0]), ...storedRows(1, 20, [])],
    });
    const { port } = makePort({ used: [addressAt(0, 0)] });

    await run(port, chainState.store, sources.store, { extend: true });

    expect(chainState.coverage).toEqual([
      {
        id: `${WALLET_ID}:0`,
        walletId: WALLET_ID,
        chain: 0,
        coveredAt: 2_000,
      },
    ]);
  });

  it("dates the coverage from the intake walk that first covers the range", async () => {
    const sources = makeSources();
    const chainState = makeChainState();
    const { port } = makePort({});

    await run(port, chainState.store, sources.store);

    expect(chainState.coverage).toEqual([
      {
        id: `${WALLET_ID}:0`,
        walletId: WALLET_ID,
        chain: 0,
        coveredAt: 2_000,
      },
      {
        id: `${WALLET_ID}:1`,
        walletId: WALLET_ID,
        chain: 1,
        coveredAt: 2_000,
      },
    ]);
  });

  it("keeps the scan and its answer when the coverage row cannot be written", async () => {
    const sources = makeSources();
    const chainState = makeChainState({
      previous: [...storedRows(0, 20, [0]), ...storedRows(1, 20, [])],
      failCoverageWrite: true,
    });
    const { port } = makePort({ used: [addressAt(0, 0)] });

    const result = await run(port, chainState.store, sources.store, {
      extend: true,
    });

    expect(result.ok).toBe(true);
    expect(result.ok && result.source.status).toBe("active");
    expect(result.ok && result.extension?.chains.external.walkedTo).toBe(21);
    expect(chainState.coverage).toEqual([]);
  });

  it("C5 — ten presses are ten extensions, each committing its rows and stating the depth", {
    timeout: 30_000,
  }, async () => {
    const sources = makeSources();
    const chainState = makeChainState();
    const used = Array.from({ length: 1_000 }, (_, index) =>
      addressAt(0, index),
    );
    const depths: number[] = [];

    for (let press = 1; press <= 10; press += 1) {
      const { port, calls } = makePort({ used });
      const result = await run(port, chainState.store, sources.store, {
        extend: true,
      });

      depths.push(
        result.ok === true
          ? (result.extension?.chains.external.walkedTo ?? 0)
          : 0,
      );
      expect(queriedIndices(calls, 0)).toEqual(
        Array.from(
          { length: EXTENSION_BATCH_SIZE },
          (_, index) => (press - 1) * EXTENSION_BATCH_SIZE + index,
        ),
      );
    }

    expect(depths).toEqual(
      Array.from(
        { length: 10 },
        (_, index) => (index + 1) * EXTENSION_BATCH_SIZE,
      ),
    );
    expect(chainState.writes()).toBe(11);
  });
});
