import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import {
  type Address,
  addressSchema,
  type ChainStateUtxo,
  chainStateUtxoSchema,
  deriveAddress,
  deriveWalletChains,
  EXTENSION_BATCH_SIZE,
  makeAddressId,
  makeUtxoId,
  type ScanFailureCode,
  UNUSED_ADDRESS_GAP,
  type WalletScan,
} from "@satbasis/core";
import { DEMO_WALLET_DESCRIPTOR } from "@satbasis/core/fixtures";
import { describe, expect, it } from "vitest";
import {
  type ChainHistoryPage,
  type ChainHistoryTransaction,
  type ChainObservedUtxo,
  ChainQueryFailure,
  type ChainQueryPort,
} from "@/lib/chain";
import {
  type ChainStateWriter,
  type ChainWalkPlan,
  scanWallet,
} from "./wallet-scan";

const ACCOUNT = {
  descriptor: DEMO_WALLET_DESCRIPTOR,
  accountType: "nativeSegwit",
} as const;

const WALLET_ID = "wallet_scan";

const WALK = deriveWalletChains(ACCOUNT);
const EXTERNAL = WALK.external.addresses;
const INTERNAL = WALK.internal.addresses;
const DERIVED = [...EXTERNAL, ...INTERNAL];

const TXID_A = "a".repeat(64);
const TXID_B = "b".repeat(64);
const TXID_C = "c".repeat(64);
const TXID_D = "d".repeat(64);

const EXTERNAL_ADDRESS = "bc1qw508d6qejxtdg4y5r3zarvary0c5xw7kv8f3t4";
const EXTERNAL_TXID = "f0".repeat(32);

const externalTransaction = (
  txid: string = TXID_C,
  valueSats = 1_000,
): ChainHistoryTransaction => ({
  txid,
  blockHeight: 900_000,
  blockTime: 1_800_000_000_000,
  vin: [{ txid: EXTERNAL_TXID, vout: 0 }],
  vout: [{ n: 0, valueSats, address: EXTERNAL_ADDRESS }],
});

type HistoryPage = readonly ChainHistoryTransaction[];

const delay = (ms: number): Promise<void> =>
  new Promise((resolve) => {
    setTimeout(resolve, ms);
  });

type AddressSelector = string | readonly string[];

const selects = (
  selector: AddressSelector | undefined,
  address: string,
): boolean =>
  selector === undefined
    ? false
    : typeof selector === "string"
      ? selector === address
      : selector.includes(address);

type RateLimit = {
  address: AddressSelector;
  retryAfterMs?: number;
  times?: number;
  pass?: "history" | "utxos";
};

type PortOptions = {
  used?: readonly string[];
  pages?: Record<string, readonly HistoryPage[]>;
  utxos?: Record<string, readonly ChainObservedUtxo[]>;
  failAt?: AddressSelector;
  failCodes?: Record<string, ScanFailureCode>;
  failCode?: ScanFailureCode;
  failTailAt?: AddressSelector;
  failUtxosAt?: AddressSelector;
  rateLimit?: RateLimit;
  delayFor?: (call: number) => number;
  spent?: Record<
    string,
    { txid: string; blockHeight: number | null; blockTime: number | null }
  >;
  fees?: Record<string, number>;
  failOutspendAt?: string;
  failTransactionAt?: string;
};

const makePort = (options: PortOptions = {}) => {
  const calls: string[] = [];
  const used = new Set(options.used ?? []);
  const inFlight = { current: 0, max: 0 };
  const refusals = new Map<string, number>();
  let call = 0;

  const refuse = (pass: "history" | "utxos", address: string): void => {
    const limit = options.rateLimit;

    if (
      limit === undefined ||
      !selects(limit.address, address) ||
      (limit.pass ?? "history") !== pass
    ) {
      return;
    }

    const key = `${pass}:${address}`;
    const remaining = refusals.get(key) ?? limit.times ?? 1;

    if (remaining <= 0) {
      return;
    }

    refusals.set(key, remaining - 1);
    throw new ChainQueryFailure("CHAIN_RATE_LIMITED", limit.retryAfterMs);
  };

  const track = async <T>(run: () => Promise<T>): Promise<T> => {
    inFlight.current += 1;
    inFlight.max = Math.max(inFlight.max, inFlight.current);

    try {
      return await run();
    } finally {
      inFlight.current -= 1;
    }
  };

  const pageAnswer = (
    address: string,
    cursor: string | undefined,
  ): ChainHistoryPage => {
    const pages = options.pages?.[address];

    if (pages === undefined) {
      return {
        transactions:
          cursor === undefined && used.has(address)
            ? [externalTransaction()]
            : [],
        nextCursor: null,
        hasNextPage: false,
      };
    }

    const index =
      cursor === undefined
        ? 0
        : pages.findIndex((page) => page[page.length - 1]?.txid === cursor) + 1;
    const page = pages[index] ?? [];
    const last = page[page.length - 1];
    const hasNextPage = pages[index + 1] !== undefined && last !== undefined;

    return {
      transactions: page,
      nextCursor: hasNextPage ? (last?.txid ?? null) : null,
      hasNextPage,
    };
  };

  const port: ChainQueryPort = {
    history: (address, cursor) =>
      track(async () => {
        const position = call;
        call += 1;
        calls.push(
          cursor === undefined
            ? `history:${address}`
            : `tail:${address}:${cursor}`,
        );
        await delay(options.delayFor?.(position) ?? 0);
        refuse("history", address);

        if (selects(options.failAt, address)) {
          throw new ChainQueryFailure(
            options.failCodes?.[address] ??
              options.failCode ??
              "CHAIN_UPSTREAM_TIMEOUT",
          );
        }

        if (cursor !== undefined && selects(options.failTailAt, address)) {
          throw new ChainQueryFailure("CHAIN_HISTORY_LIMIT_EXCEEDED");
        }

        return pageAnswer(address, cursor);
      }),
    utxos: (address) =>
      track(async () => {
        const position = call;
        call += 1;
        calls.push(`utxos:${address}`);
        await delay(options.delayFor?.(position) ?? 0);
        refuse("utxos", address);

        if (selects(options.failUtxosAt, address)) {
          throw new ChainQueryFailure("CHAIN_UPSTREAM_ERROR");
        }

        return options.utxos?.[address] ?? [];
      }),
    outspend: (txid, vout) =>
      track(async () => {
        const key = `${txid}:${vout}`;
        calls.push(`outspend:${key}`);

        if (key === options.failOutspendAt) {
          throw new ChainQueryFailure("CHAIN_UPSTREAM_ERROR");
        }

        const spend = options.spent?.[key];

        return spend === undefined
          ? ({ spent: false } as const)
          : ({ spent: true, vin: 0, ...spend } as const);
      }),
    transaction: (txid) =>
      track(async () => {
        calls.push(`transaction:${txid}`);

        if (txid === options.failTransactionAt) {
          throw new ChainQueryFailure("CHAIN_TRANSACTION_NOT_FOUND");
        }

        return { feeSats: options.fees?.[txid] ?? 0 };
      }),
  };

  return { port, calls, inFlight };
};

type RepositoryOptions = {
  failAddressWrite?: boolean;
  failAddressWriteFor?: 0 | 1;
  failUtxoWrite?: boolean;
};

const makeRepository = (options: RepositoryOptions = {}) => {
  const addresses: Address[] = [];
  const utxos: ChainStateUtxo[] = [];
  const writes: Address[][] = [];

  const repository: ChainStateWriter = {
    recordAddresses: async (rows) => {
      if (
        options.failAddressWrite === true ||
        rows.some((row) => row.chain === options.failAddressWriteFor)
      ) {
        throw new Error("quota exceeded");
      }

      writes.push([...rows]);

      for (const row of rows) {
        const position = addresses.findIndex((stored) => stored.id === row.id);

        if (position === -1) {
          addresses.push(row);
        } else {
          addresses[position] = row;
        }
      }
    },
    recordUtxos: async (rows) => {
      if (options.failUtxoWrite === true) {
        throw new Error("quota exceeded");
      }

      for (const row of rows) {
        const position = utxos.findIndex((stored) => stored.id === row.id);

        if (position === -1) {
          utxos.push(row);
        } else {
          utxos[position] = row;
        }
      }
    },
    listUtxos: async () => [...utxos],
  };

  return { repository, addresses, utxos, writes };
};

const scan = (
  port: ChainQueryPort,
  repository: ChainStateWriter,
  options: {
    walletId?: string;
    limit?: number;
    plans?: Record<0 | 1, ChainWalkPlan>;
    wait?: (ms: number) => Promise<void>;
    onProgress?: (scan: WalletScan) => void;
  } = {},
) =>
  scanWallet({
    walletId: options.walletId ?? WALLET_ID,
    account: ACCOUNT,
    port,
    repository,
    limit: options.limit,
    plans: options.plans,
    wait: options.wait,
    onProgress: options.onProgress,
  });

const addressesOf = (addresses: readonly { address: string }[]): string[] =>
  addresses.map((address) => address.address);

const sortByChainThenIndex = (left: Address, right: Address): number =>
  left.chain - right.chain || left.index - right.index;

describe("scanWallet: the walk and its cost", () => {
  it("queries every walked address on its own and nothing else", async () => {
    const { port, calls } = makePort();
    const { repository } = makeRepository();

    await scan(port, repository);

    expect([...calls].sort()).toEqual(
      DERIVED.map((address) => `history:${address.address}`).sort(),
    );
    expect(new Set(calls).size).toBe(calls.length);
    expect(calls.join(" ")).not.toContain(DEMO_WALLET_DESCRIPTOR);
    expect(
      addressesOf(EXTERNAL).every((address) => address.startsWith("bc1q")),
    ).toBe(true);
  });

  it("C1, C2, C13 (#263) — costs the gap per chain plus one history request per used address", async () => {
    const used = [
      EXTERNAL[0].address,
      EXTERNAL[1].address,
      INTERNAL[0].address,
      INTERNAL[1].address,
    ];
    const historyWithinTheBound: readonly HistoryPage[] = [
      [externalTransaction(TXID_A), externalTransaction(TXID_B)],
    ];
    const pages = Object.fromEntries(
      used.map((address) => [address, historyWithinTheBound]),
    );
    const { port, calls } = makePort({ used, pages });
    const { repository } = makeRepository();

    await scan(port, repository);

    const history = calls.filter((call) => call.startsWith("history:"));
    const tails = calls.filter((call) => call.startsWith("tail:"));
    const utxos = calls.filter((call) => call.startsWith("utxos:"));

    for (const address of used) {
      expect(
        history.filter((call) => call === `history:${address}`),
      ).toHaveLength(1);
    }

    expect(history).toHaveLength(UNUSED_ADDRESS_GAP * 2);
    expect(new Set(history).size).toBe(history.length);
    expect(tails).toEqual([]);
    expect(utxos).toHaveLength(used.length);
  });

  it("C13, C14 (#263) — continues from the cursor the relay names, not from the page's last entry", async () => {
    const address = EXTERNAL[0].address;
    const sent: Array<{ address: string; cursor: string | undefined }> = [];
    const { port } = makePort({ used: [address] });
    const relayed: ChainQueryPort = {
      ...port,
      history: async (readAddress, cursor) => {
        sent.push({ address: readAddress, cursor });

        if (readAddress !== address) {
          return { transactions: [], nextCursor: null, hasNextPage: false };
        }

        return sent.filter((call) => call.address === address).length === 1
          ? {
              transactions: [externalTransaction(TXID_B)],
              nextCursor: TXID_D,
              hasNextPage: true,
            }
          : { transactions: [], nextCursor: null, hasNextPage: false };
      },
    };
    const { repository } = makeRepository();

    const result = await scan(relayed, repository);

    expect(result.ok).toBe(true);
    expect(sent.filter((call) => call.address === address)).toEqual([
      { address, cursor: undefined },
      { address, cursor: TXID_D },
    ]);
  });

  it("C14 (#263) — reads no further chunk when the relay says there is none", async () => {
    const address = EXTERNAL[0].address;
    const pending: ChainHistoryTransaction = {
      ...externalTransaction(TXID_D),
      blockHeight: null,
      blockTime: null,
    };
    const { port, calls } = makePort({
      used: [address],
      pages: { [address]: [[pending]] },
    });
    const { repository } = makeRepository();

    const result = await scan(port, repository);

    expect(result.ok).toBe(true);
    expect(calls.filter((call) => call.startsWith("tail:"))).toEqual([]);
  });

  it("keeps more than one request in flight", async () => {
    const { port, inFlight } = makePort();
    const { repository } = makeRepository();

    await scan(port, repository);

    expect(inFlight.max).toBeGreaterThan(1);
  });

  it("reaches the same outcome whatever order the answers resolve in", async () => {
    const used = [
      EXTERNAL[0].address,
      EXTERNAL[19].address,
      INTERNAL[3].address,
    ];
    const utxos = {
      [EXTERNAL[19].address]: [
        {
          txid: TXID_A,
          vout: 0,
          valueSats: 10_000,
          blockHeight: 800_000,
          blockTime: 1_700_000_000_000,
        },
      ],
      [EXTERNAL[0].address]: [
        {
          txid: TXID_B,
          vout: 3,
          valueSats: 20_000,
          blockHeight: null,
          blockTime: null,
        },
      ],
    };
    const forwardPort = makePort({ used, utxos });
    const reversePort = makePort({
      used,
      utxos,
      delayFor: (call) => Math.max(0, DERIVED.length - call),
    });
    const forward = makeRepository();
    const reverse = makeRepository();

    const first = await scan(forwardPort.port, forward.repository);
    const second = await scan(reversePort.port, reverse.repository);

    expect(second).toEqual(first);
    expect([...reverse.addresses].sort(sortByChainThenIndex)).toEqual(
      [...forward.addresses].sort(sortByChainThenIndex),
    );
    expect(reverse.utxos).toEqual(forward.utxos);
    expect(forward.utxos.map((row) => row.addressId)).toEqual([
      makeAddressId({ walletId: WALLET_ID, chain: 0, index: 0 }),
      makeAddressId({ walletId: WALLET_ID, chain: 0, index: 19 }),
    ]);
  });

  it("reports progress from its own counts, with no boundary state in flight", async () => {
    const { port } = makePort({ used: [EXTERNAL[0].address] });
    const { repository } = makeRepository();
    const snapshots: WalletScan[] = [];

    await scan(port, repository, {
      onProgress: (snapshot) => snapshots.push(snapshot),
    });

    expect(snapshots).toHaveLength(DERIVED.length);
    expect(snapshots.every((snapshot) => snapshot.status === "scanning")).toBe(
      true,
    );
    expect(
      snapshots.every(
        (snapshot) =>
          snapshot.chains.external.boundaryState === null &&
          snapshot.chains.internal.boundaryState === null,
      ),
    ).toBe(true);
    expect(snapshots.at(-1)?.chains.external.scannedAddresses).toBe(
      UNUSED_ADDRESS_GAP,
    );
    expect(snapshots.at(-1)?.chains.internal.scannedAddresses).toBe(
      UNUSED_ADDRESS_GAP,
    );
  });
});

describe("scanWallet: the rows it persists", () => {
  it("persists every walked address with the derived fields", async () => {
    const { port } = makePort();
    const { repository, addresses } = makeRepository();

    await scan(port, repository);

    expect(addresses).toHaveLength(DERIVED.length);
    expect(addresses.map((row) => row.id)).toEqual(
      DERIVED.map((address) =>
        makeAddressId({
          walletId: WALLET_ID,
          chain: address.chain,
          index: address.index,
        }),
      ),
    );
    expect(addresses.map((row) => row.address)).toEqual(addressesOf(DERIVED));
    expect(addresses.map((row) => row.derivationPath)).toEqual(
      DERIVED.map((address) => address.derivationPath),
    );
    expect(addresses.map((row) => row.chain)).toEqual(
      DERIVED.map((address) => address.chain),
    );
    expect(addresses.every((row) => row.walletId === WALLET_ID)).toBe(true);
    expect(addresses.every((row) => row.used === false)).toBe(true);
    expect(addresses.map((row) => addressSchema.parse(row))).toEqual(addresses);
  });

  it("reads used off the history, not off the holdings", async () => {
    const spent = EXTERNAL[4].address;
    const { port, calls } = makePort({ used: [spent] });
    const { repository, addresses, utxos } = makeRepository();

    const result = await scan(port, repository);

    expect(addresses.find((row) => row.address === spent)?.used).toBe(true);
    expect(calls).toContain(`utxos:${spent}`);
    expect(utxos).toEqual([]);
    expect(result.ok && result.scan).toMatchObject({
      utxoCount: 0,
      chains: { external: { usedAddresses: 1 } },
    });
  });

  it("writes one row per output, with the unconfirmed one counted", async () => {
    const holding = EXTERNAL[0].address;
    const confirmed: ChainObservedUtxo = {
      txid: TXID_A,
      vout: 0,
      valueSats: 150_000,
      blockHeight: 800_000,
      blockTime: 1_700_000_000_000,
    };
    const unconfirmed: ChainObservedUtxo = {
      txid: TXID_B,
      vout: 1,
      valueSats: 20_000,
      blockHeight: null,
      blockTime: null,
    };
    const { port } = makePort({
      used: [holding],
      utxos: { [holding]: [confirmed, unconfirmed] },
    });
    const { repository, utxos } = makeRepository();

    const result = await scan(port, repository);

    expect(utxos).toEqual([
      {
        id: makeUtxoId({ walletId: WALLET_ID, txid: TXID_A, vout: 0 }),
        walletId: WALLET_ID,
        addressId: makeAddressId({
          walletId: WALLET_ID,
          chain: 0,
          index: 0,
        }),
        txid: TXID_A,
        vout: 0,
        valueSats: 150_000,
        blockHeight: 800_000,
        blockTime: 1_700_000_000_000,
        linkedEventId: null,
        spentByTxid: null,
        spentBlockHeight: null,
        spentBlockTime: null,
        spentFeeSats: null,
      },
      {
        id: makeUtxoId({ walletId: WALLET_ID, txid: TXID_B, vout: 1 }),
        walletId: WALLET_ID,
        addressId: makeAddressId({
          walletId: WALLET_ID,
          chain: 0,
          index: 0,
        }),
        txid: TXID_B,
        vout: 1,
        valueSats: 20_000,
        blockHeight: null,
        blockTime: null,
        linkedEventId: null,
        spentByTxid: null,
        spentBlockHeight: null,
        spentBlockTime: null,
        spentFeeSats: null,
      },
    ]);
    expect(utxos.map((row) => chainStateUtxoSchema.parse(row))).toEqual(utxos);
    expect(result.ok && result.scan.utxoCount).toBe(2);
  });

  it("keys every row by the wallet being scanned", async () => {
    const { port } = makePort({ used: [EXTERNAL[0].address] });
    const first = makeRepository();
    const second = makeRepository();

    await scan(port, first.repository, { walletId: "wallet_a" });
    await scan(port, second.repository, { walletId: "wallet_b" });

    expect(first.addresses.every((row) => row.id.startsWith("wallet_a:"))).toBe(
      true,
    );
    expect(
      second.addresses.every((row) => row.id.startsWith("wallet_b:")),
    ).toBe(true);
    expect(first.addresses.map((row) => row.address)).toEqual(
      second.addresses.map((row) => row.address),
    );
    expect(first.addresses[0]?.id).not.toBe(second.addresses[0]?.id);
  });
});

describe("scanWallet: the boundary it reports", () => {
  it("reports complete when the gap ended both chains", async () => {
    const { port } = makePort();
    const { repository } = makeRepository();

    const result = await scan(port, repository);

    expect(result.ok && result.scan).toEqual({
      status: "complete",
      utxoCount: 0,
      chains: {
        external: {
          gapLimit: UNUSED_ADDRESS_GAP,
          scannedAddresses: UNUSED_ADDRESS_GAP,
          usedAddresses: 0,
          boundaryState: "complete",
        },
        internal: {
          gapLimit: UNUSED_ADDRESS_GAP,
          scannedAddresses: UNUSED_ADDRESS_GAP,
          usedAddresses: 0,
          boundaryState: "complete",
        },
      },
    });
  });

  it("reports a limit reached on an unused boundary", async () => {
    const { port } = makePort({ used: [EXTERNAL[0].address] });
    const { repository } = makeRepository();

    const result = await scan(port, repository);

    expect(result.ok && result.scan.chains.external).toMatchObject({
      scannedAddresses: UNUSED_ADDRESS_GAP,
      usedAddresses: 1,
      boundaryState: "limitReachedBoundaryUnused",
    });
  });

  it("creates a wallet whose limit was reached with the boundary used", async () => {
    const used = addressesOf(EXTERNAL);
    const { port } = makePort({ used });
    const { repository, addresses } = makeRepository();

    const result = await scan(port, repository);

    expect(result.ok).toBe(true);
    expect(result.ok && result.scan.chains.external).toMatchObject({
      scannedAddresses: UNUSED_ADDRESS_GAP,
      usedAddresses: UNUSED_ADDRESS_GAP,
      boundaryState: "limitReachedBoundaryUsed",
    });
    expect(result.ok && result.scan.chains.internal.boundaryState).toBe(
      "complete",
    );
    expect(addresses).toHaveLength(DERIVED.length);
  });
});

describe("scanWallet: what a failure leaves behind", () => {
  it("C1 (#220) — commits the addresses before a refused index and keeps the other chain's rows", async () => {
    const refused = EXTERNAL[3].address;
    const { port, calls } = makePort({
      used: [EXTERNAL[0].address],
      failAt: refused,
      failCode: "CHAIN_HISTORY_LIMIT_EXCEEDED",
    });
    const { repository, addresses } = makeRepository();

    const result = await scan(port, repository);

    expect(result.ok).toBe(true);
    expect(result.ok && result.code).toBe("CHAIN_HISTORY_LIMIT_EXCEEDED");
    expect(
      addresses.filter((row) => row.chain === 0).map((row) => row.address),
    ).toEqual(addressesOf(EXTERNAL.slice(0, 3)));
    expect(addresses.filter((row) => row.chain === 1)).toHaveLength(
      UNUSED_ADDRESS_GAP,
    );
    expect(calls.filter((call) => call === `history:${refused}`)).toHaveLength(
      1,
    );
  });

  it("C2 (#220) — reports the rows it committed and an inconclusive state", async () => {
    const { port } = makePort({
      used: [EXTERNAL[0].address],
      failAt: EXTERNAL[3].address,
      failCode: "CHAIN_HISTORY_LIMIT_EXCEEDED",
    });
    const { repository } = makeRepository();

    const result = await scan(port, repository);

    expect(result.ok && result.scan.chains.external).toEqual({
      gapLimit: UNUSED_ADDRESS_GAP,
      scannedAddresses: 3,
      usedAddresses: 1,
      boundaryState: "inconclusive",
    });
    expect(result.ok && result.walk.external).toMatchObject({
      state: "inconclusive",
      scannedCount: 3,
      usedCount: 1,
      highestUsedIndex: 0,
      boundaryUsed: false,
    });
    expect(
      result.ok && result.walk.external.addresses.map((row) => row.index),
    ).toEqual([0, 1, 2]);
    expect(result.ok && result.scan.chains.internal).toEqual({
      gapLimit: UNUSED_ADDRESS_GAP,
      scannedAddresses: UNUSED_ADDRESS_GAP,
      usedAddresses: 0,
      boundaryState: "complete",
    });
  });

  it("maps a failure the relay did not name to a query code", async () => {
    const { port } = makePort();
    const { repository } = makeRepository();
    const failing: ChainQueryPort = {
      ...port,
      history: async () => {
        throw new Error("upstream body with an address in it");
      },
    };

    const result = await scan(failing, repository);

    expect(result).toMatchObject({ ok: false, code: "CHAIN_QUERY_FAILED" });
  });

  it("C3 (#220) — a refusal at both chains' first address commits nothing and keeps the stored rows", async () => {
    const { port } = makePort({
      failAt: [EXTERNAL[0].address, INTERNAL[0].address],
      failCode: "CHAIN_HISTORY_LIMIT_EXCEEDED",
    });
    const { repository, addresses, utxos } = makeRepository();
    const kept: Address = {
      id: makeAddressId({ walletId: WALLET_ID, chain: 0, index: 0 }),
      walletId: WALLET_ID,
      chain: 0,
      index: 0,
      address: EXTERNAL[0].address,
      derivationPath: "0/0",
      used: false,
    };

    addresses.push(kept);

    const result = await scan(port, repository);

    expect(result).toMatchObject({
      ok: false,
      code: "CHAIN_HISTORY_LIMIT_EXCEEDED",
      scan: {
        status: "error",
        utxoCount: 0,
        chains: {
          external: {
            scannedAddresses: 0,
            usedAddresses: 0,
            boundaryState: null,
          },
          internal: {
            scannedAddresses: 0,
            usedAddresses: 0,
            boundaryState: null,
          },
        },
      },
    });
    expect(addresses).toEqual([kept]);
    expect(utxos).toEqual([]);
  });

  it("C3 (#220) — names the same code for two refusals whatever order the chains resolve in", async () => {
    const refused = [EXTERNAL[0].address, INTERNAL[0].address];
    const codes = {
      [EXTERNAL[0].address]: "CHAIN_UTXO_LIMIT_EXCEEDED",
      [INTERNAL[0].address]: "CHAIN_UPSTREAM_ERROR",
    } as const;
    const forward = makeRepository();
    const reverse = makeRepository();

    const first = await scan(
      makePort({ failAt: refused, failCodes: codes }).port,
      forward.repository,
    );
    const second = await scan(
      makePort({
        failAt: refused,
        failCodes: codes,
        delayFor: (call) => Math.max(0, DERIVED.length - call),
      }).port,
      reverse.repository,
    );

    expect(first).toMatchObject({
      ok: false,
      code: "CHAIN_UTXO_LIMIT_EXCEEDED",
    });
    expect(second).toMatchObject({
      ok: false,
      code: "CHAIN_UTXO_LIMIT_EXCEEDED",
    });
  });

  it("C6 (#220) — reports error when no address write landed", async () => {
    const { port } = makePort({ used: [EXTERNAL[0].address] });
    const { repository, addresses, utxos } = makeRepository({
      failAddressWrite: true,
    });

    const result = await scan(port, repository);

    expect(result).toMatchObject({
      ok: false,
      code: "CHAIN_STATE_WRITE_FAILED",
    });
    expect(addresses).toEqual([]);
    expect(utxos).toEqual([]);
  });

  it("C6 (#220) — keeps the address rows a failed utxo write left usable", async () => {
    const holding = EXTERNAL[0].address;
    const { port } = makePort({
      used: [holding],
      utxos: {
        [holding]: [
          {
            txid: TXID_A,
            vout: 0,
            valueSats: 1_000,
            blockHeight: 800_000,
            blockTime: 1_700_000_000_000,
          },
        ],
      },
    });
    const { repository, addresses, utxos } = makeRepository({
      failUtxoWrite: true,
    });

    const result = await scan(port, repository);

    expect(result.ok).toBe(true);
    expect(result.ok && result.code).toBe("CHAIN_STATE_WRITE_FAILED");
    expect(addresses).toHaveLength(DERIVED.length);
    expect(utxos).toEqual([]);
  });

  it("C18 — a chain whose address write failed reads inconclusive over the rows it committed", async () => {
    const { port } = makePort({
      used: [EXTERNAL[0].address, INTERNAL[0].address],
    });
    const { repository, addresses } = makeRepository({
      failAddressWriteFor: 0,
    });

    const result = await scan(port, repository, {
      limit: UNUSED_ADDRESS_GAP + 1,
    });

    expect(result.ok).toBe(true);
    expect(result.ok && result.code).toBe("CHAIN_STATE_WRITE_FAILED");
    expect(result.ok && result.scan.chains.external).toMatchObject({
      boundaryState: "inconclusive",
      scannedAddresses: 0,
      usedAddresses: 0,
    });
    expect(result.ok && result.walk.external.addresses).toEqual([]);
    expect(result.ok && result.scan.chains.internal).toMatchObject({
      boundaryState: "complete",
      scannedAddresses: UNUSED_ADDRESS_GAP + 1,
    });
    expect(new Set(addresses.map((row) => row.chain))).toEqual(new Set([1]));
  });
});

describe("scanWallet: the discovery walk", () => {
  const USED_INDICES = Array.from(
    { length: EXTENSION_BATCH_SIZE },
    (_, index) => index,
  );
  const deeper = deriveWalletChains(ACCOUNT, {
    usedIndices: { external: USED_INDICES },
    limit: EXTENSION_BATCH_SIZE,
  });
  const deeperExternal = deeper.external.addresses;

  it("stores exactly the addresses it asked the relay about", async () => {
    const { port, calls } = makePort({ used: [EXTERNAL[0].address] });
    const { repository, addresses } = makeRepository();

    await scan(port, repository, { limit: EXTENSION_BATCH_SIZE });

    const queried = calls
      .filter((call) => call.startsWith("history:"))
      .map((call) => call.slice("history:".length));

    expect(addresses.map((row) => row.address).sort()).toEqual(
      [...queried].sort(),
    );
    expect(
      addresses.filter((row) => row.chain === 0).map((row) => row.index),
    ).toEqual(Array.from({ length: 21 }, (_, index) => index));
  });

  it("queries past a used index at the raised limit instead of stopping at twenty", async () => {
    const { port, calls } = makePort({ used: [EXTERNAL[19].address] });
    const { repository } = makeRepository();

    const result = await scan(port, repository, {
      limit: EXTENSION_BATCH_SIZE,
    });

    expect(result.ok && result.scan.chains.external).toMatchObject({
      scannedAddresses: 40,
      usedAddresses: 1,
      boundaryState: "complete",
    });
    expect(calls).toContain(`history:${deeperExternal[20].address}`);
    expect(calls).toContain(`history:${deeperExternal[39].address}`);
  });

  it("reaches the raised limit when every address up to it was used", {
    timeout: 20_000,
  }, async () => {
    const { port } = makePort({
      used: deeperExternal.map((address) => address.address),
    });
    const { repository, addresses } = makeRepository();

    const result = await scan(port, repository, {
      limit: EXTENSION_BATCH_SIZE,
    });

    expect(result.ok && result.scan.chains.external).toMatchObject({
      scannedAddresses: EXTENSION_BATCH_SIZE,
      usedAddresses: EXTENSION_BATCH_SIZE,
      boundaryState: "limitReachedBoundaryUsed",
    });
    expect(addresses.filter((row) => row.chain === 0)).toHaveLength(
      EXTENSION_BATCH_SIZE,
    );
  });

  it("writes only the addresses a second, narrower scan queried", async () => {
    const used = [EXTERNAL[0].address];
    const { port: widePort } = makePort({ used });
    const { repository, addresses, writes } = makeRepository();

    await scan(widePort, repository, { limit: EXTENSION_BATCH_SIZE });
    const before = writes.length;
    const wide = addresses.length;
    const { port, calls } = makePort({ used });

    await scan(port, repository);

    const queried = calls
      .filter((call) => call.startsWith("history:"))
      .map((call) => call.slice("history:".length));

    expect(
      writes
        .slice(before)
        .flat()
        .map((row) => row.address)
        .sort(),
    ).toEqual([...queried].sort());
    expect(addresses).toHaveLength(wide);
  });
});

describe("scanWallet: an extension's range", () => {
  const skipProven: ChainWalkPlan = {
    mode: "skip",
    state: { highestUsedIndex: 19, unusedRun: 20, gapProven: true },
  };

  const queried = (calls: readonly string[]): string[] =>
    calls
      .filter((call) => call.startsWith("history:"))
      .map((call) => call.slice("history:".length));

  it("derives and queries only the batch past the stored depth", async () => {
    const { port, calls } = makePort();
    const { repository, addresses } = makeRepository();

    await scan(port, repository, {
      plans: {
        0: {
          mode: "walk",
          start: 200,
          limit: 300,
          seed: { highestUsedIndex: 199, unusedRun: 0 },
        },
        1: skipProven,
      },
    });

    const expected = Array.from(
      { length: UNUSED_ADDRESS_GAP },
      (_, offset) => deriveAddress(ACCOUNT, 0, 200 + offset).address,
    );

    expect(queried(calls)).toEqual(expected);
    expect(
      addresses.filter((row) => row.chain === 0).map((row) => row.index),
    ).toEqual(
      Array.from({ length: UNUSED_ADDRESS_GAP }, (_, offset) => 200 + offset),
    );
    expect(addresses.filter((row) => row.chain === 1)).toEqual([]);
  });

  it("seeds the gap run from the stored tail so the proof spans the boundary", async () => {
    const { port, calls } = makePort();
    const { repository } = makeRepository();

    const result = await scan(port, repository, {
      plans: {
        0: {
          mode: "walk",
          start: 20,
          limit: 120,
          seed: { highestUsedIndex: 19, unusedRun: 5 },
        },
        1: skipProven,
      },
    });

    expect(queried(calls)).toEqual(
      Array.from(
        { length: 15 },
        (_, offset) => deriveAddress(ACCOUNT, 0, 20 + offset).address,
      ),
    );
    expect(result.ok && result.walk.external.highestUsedIndex).toBe(19);
    expect(result.ok && result.walk.external.state).toBe("complete");
  });

  it("reports a payment the walk saw to an address its own batch covers", async () => {
    const paid = deriveAddress(ACCOUNT, 0, 60).address;
    const later: ChainHistoryTransaction = {
      ...externalTransaction(),
      vout: [{ n: 0, valueSats: 1_000, address: paid }],
    };
    const { port } = makePort({
      pages: {
        [deriveAddress(ACCOUNT, 0, 5).address]: [[later]],
      },
    });
    const { repository, addresses } = makeRepository();

    const result = await scan(port, repository, { limit: 100 });

    expect(result.ok && result.observedBeyond[0]).toBe(true);
    expect(result.ok && result.observedBeyond[1]).toBe(false);
    expect(addresses.map((row) => row.address)).not.toContain(paid);
    expect(result.ok && result.scan.chains.external.boundaryState).toBe(
      "complete",
    );
  });

  it("treats a proven chain it was told to skip as no work and no failure", async () => {
    const { port, calls } = makePort();
    const { repository } = makeRepository();

    const result = await scan(port, repository, {
      plans: { 0: skipProven, 1: skipProven },
    });

    expect(result.ok).toBe(true);
    expect(calls).toEqual([]);
    expect(result.ok && result.scan.status).toBe("complete");
    expect(result.ok && result.code).toBeNull();
  });

  it("paces on the relay's own wait and no budget or window value appears in apps/web/src", async () => {
    const walk = await readFile(
      new URL("./wallet-scan.ts", import.meta.url),
      "utf8",
    );
    const root = fileURLToPath(new URL("../../", import.meta.url));
    const names = (await readdir(root, { recursive: true })).filter(
      (name) => name.endsWith(".ts") || name.endsWith(".tsx"),
    );
    const scanned = await Promise.all(
      names.map(async (name) => ({
        name,
        source: await readFile(join(root, name), "utf8"),
      })),
    );

    expect(
      scanned
        .filter(({ source }) => /CHAIN_RATE_LIMIT_(BUDGET|WINDOW)/.test(source))
        .map(({ name }) => name),
    ).toEqual([]);
    expect(walk).toMatch(/retryAfterMs/);
  });

  it("keeps the boundary statement when no payment was seen past the walk", async () => {
    const { port } = makePort({ used: [EXTERNAL[5].address] });
    const { repository } = makeRepository();

    const result = await scan(port, repository, { limit: 100 });

    expect(result.ok && result.observedBeyond).toEqual({ 0: false, 1: false });
    expect(result.ok && result.scan.chains.external.boundaryState).toBe(
      "complete",
    );
  });
});

describe("scanWallet: a refusal the relay calls temporary", () => {
  it("pauses for the relay's wait and asks the refused address again", async () => {
    const refused = EXTERNAL[5].address;
    const { port, calls } = makePort({
      used: [EXTERNAL[0].address],
      rateLimit: { address: refused, retryAfterMs: 4321 },
    });
    const { repository } = makeRepository();
    const waits: number[] = [];

    const result = await scan(port, repository, {
      wait: async (ms) => {
        waits.push(ms);
      },
    });

    expect(waits).toEqual([4321]);
    expect(result.ok).toBe(true);
    expect(calls.filter((call) => call === `history:${refused}`)).toHaveLength(
      2,
    );

    const answered = calls.filter(
      (call) => call.startsWith("history:") && call !== `history:${refused}`,
    );

    expect(new Set(answered).size).toBe(answered.length);
  });

  it("keeps waiting while the relay keeps refusing", async () => {
    const refused = EXTERNAL[5].address;
    const { port, calls } = makePort({
      used: [EXTERNAL[0].address],
      rateLimit: { address: refused, retryAfterMs: 250, times: 3 },
    });
    const { repository } = makeRepository();
    const waits: number[] = [];

    const result = await scan(port, repository, {
      wait: async (ms) => {
        waits.push(ms);
      },
    });

    expect(waits).toEqual([250, 250, 250]);
    expect(result.ok).toBe(true);
    expect(calls.filter((call) => call === `history:${refused}`)).toHaveLength(
      4,
    );
  });

  it("waits the relay's duration when no wait is supplied", async () => {
    const { port } = makePort({
      used: [EXTERNAL[0].address],
      rateLimit: { address: EXTERNAL[1].address, retryAfterMs: 0 },
    });
    const { repository } = makeRepository();

    const result = await scan(port, repository);

    expect(result.ok).toBe(true);
  });

  it("C5 (#220) — asks a transient refusal twice and an upstream cap once, with no wait of its own", async () => {
    const transient = EXTERNAL[2].address;
    const capped = INTERNAL[4].address;
    const { port, calls } = makePort({
      failAt: [transient, capped],
      failCodes: {
        [transient]: "CHAIN_UPSTREAM_TIMEOUT",
        [capped]: "CHAIN_UTXO_LIMIT_EXCEEDED",
      },
    });
    const { repository } = makeRepository();
    const waits: number[] = [];

    const result = await scan(port, repository, {
      wait: async (ms) => {
        waits.push(ms);
      },
    });

    expect(
      calls.filter((call) => call === `history:${transient}`),
    ).toHaveLength(2);
    expect(calls.filter((call) => call === `history:${capped}`)).toHaveLength(
      1,
    );
    expect(waits).toEqual([]);
    expect(result.ok && result.code).toBe("CHAIN_UPSTREAM_TIMEOUT");
  });

  it("C4 (#220) — skips a refused address's outputs and stores the others", async () => {
    const refused = EXTERNAL[0].address;
    const answered = EXTERNAL[3].address;
    const { port } = makePort({
      used: [refused, answered],
      failUtxosAt: refused,
      utxos: {
        [answered]: [
          {
            txid: TXID_A,
            vout: 0,
            valueSats: 5_000,
            blockHeight: 800_000,
            blockTime: 1_700_000_000_000,
          },
        ],
      },
    });
    const { repository, addresses, utxos } = makeRepository();

    const result = await scan(port, repository);

    expect(result.ok).toBe(true);
    expect(result.ok && result.code).toBe("CHAIN_UPSTREAM_ERROR");
    expect(addresses).toHaveLength(DERIVED.length);
    expect(utxos.map((row) => row.id)).toContain(
      makeUtxoId({ walletId: WALLET_ID, txid: TXID_A, vout: 0 }),
    );
    expect(result.ok && result.scan.chains.external.boundaryState).toBe(
      "limitReachedBoundaryUnused",
    );
    expect(result.ok && result.scan.utxoCount).toBe(utxos.length);
  });

  it("pauses the utxos pass without restarting or discarding the walk", async () => {
    const refused = EXTERNAL[0].address;
    const { port, calls } = makePort({
      used: [refused],
      rateLimit: { address: refused, pass: "utxos", retryAfterMs: 250 },
    });
    const { repository, addresses } = makeRepository();
    const waits: number[] = [];

    const result = await scan(port, repository, {
      wait: async (ms) => {
        waits.push(ms);
      },
    });

    expect(waits).toEqual([250]);
    expect(result.ok).toBe(true);
    expect(calls.filter((call) => call === `utxos:${refused}`)).toHaveLength(2);
    expect(addresses).toHaveLength(DERIVED.length);
  });

  it("ends in exactly the outcome an unpaced walk reaches", async () => {
    const used = [EXTERNAL[0].address, EXTERNAL[3].address];
    const utxos = {
      [EXTERNAL[0].address]: [
        {
          txid: TXID_A,
          vout: 0,
          valueSats: 10_000,
          blockHeight: 800_000,
          blockTime: 1_700_000_000_000,
        },
      ],
    };
    const unpacedPort = makePort({ used, utxos });
    const unpacedRepository = makeRepository();
    const unpaced = await scan(unpacedPort.port, unpacedRepository.repository);
    const pacedPort = makePort({
      used,
      utxos,
      rateLimit: { address: EXTERNAL[3].address, retryAfterMs: 700 },
    });
    const pacedRepository = makeRepository();
    const waits: number[] = [];

    const paced = await scan(pacedPort.port, pacedRepository.repository, {
      wait: async (ms) => {
        waits.push(ms);
      },
    });

    expect(waits).toEqual([700]);
    expect(paced).toEqual(unpaced);
    expect([...pacedRepository.addresses].sort(sortByChainThenIndex)).toEqual(
      [...unpacedRepository.addresses].sort(sortByChainThenIndex),
    );
    expect(pacedRepository.utxos).toEqual(unpacedRepository.utxos);
  });

  it("keeps reporting progress while a pause is in progress", async () => {
    const snapshots: WalletScan[] = [];
    let arrivedDuringWait = 0;
    const { port } = makePort({
      rateLimit: { address: EXTERNAL[0].address, retryAfterMs: 1 },
      delayFor: () => 1,
    });
    const { repository } = makeRepository();

    const result = await scan(port, repository, {
      wait: async () => {
        const before = snapshots.length;

        await delay(10);
        arrivedDuringWait = snapshots.length - before;
      },
      onProgress: (snapshot) => snapshots.push(snapshot),
    });

    expect(result.ok).toBe(true);
    expect(arrivedDuringWait).toBeGreaterThan(0);
    expect(
      snapshots.some(
        (snapshot) => snapshot.chains.internal.scannedAddresses > 0,
      ),
    ).toBe(true);
    expect(snapshots.at(-1)?.chains.external.scannedAddresses).toBe(
      UNUSED_ADDRESS_GAP,
    );
  });

  it("ends the scan when the refusal names no usable wait", async () => {
    const refused = EXTERNAL[0].address;
    const { port, calls } = makePort({
      rateLimit: { address: [EXTERNAL[0].address, INTERNAL[0].address] },
    });
    const { repository, addresses, utxos } = makeRepository();
    const waits: number[] = [];

    const result = await scan(port, repository, {
      wait: async (ms) => {
        waits.push(ms);
      },
    });

    expect(waits).toEqual([]);
    expect(result).toMatchObject({
      ok: false,
      code: "CHAIN_RATE_LIMITED",
    });
    expect(calls.filter((call) => call === `history:${refused}`)).toHaveLength(
      1,
    );
    expect(addresses).toEqual([]);
    expect(utxos).toEqual([]);
  });
});

describe("scanWallet: the spends of stored outputs", () => {
  const holding = EXTERNAL[0].address;
  const SPEND_TXID = "f".repeat(64);
  const SPEND_HEIGHT = 800_010;
  const SPEND_TIME = 1_700_000_060_000;

  const firstScan = async () => {
    const { port } = makePort({
      used: [holding],
      utxos: {
        [holding]: [
          {
            txid: TXID_A,
            vout: 0,
            valueSats: 120_000,
            blockHeight: 800_000,
            blockTime: 1_700_000_000_000,
          },
        ],
      },
    });
    const state = makeRepository();

    await scan(port, state.repository);

    return state;
  };

  it("C1 (#246) — observes a spend of an output today's /utxo answer no longer returns", async () => {
    const state = await firstScan();
    const { port, calls } = makePort({
      used: [holding],
      utxos: { [holding]: [] },
      spent: {
        [`${TXID_A}:0`]: {
          txid: SPEND_TXID,
          blockHeight: SPEND_HEIGHT,
          blockTime: SPEND_TIME,
        },
      },
    });

    await scan(port, state.repository);

    const [row] = state.utxos;
    expect(row?.spentByTxid).toBe(SPEND_TXID);
    expect(row?.spentBlockHeight).toBe(SPEND_HEIGHT);
    expect(row?.spentBlockTime).toBe(SPEND_TIME);
    expect(calls).toContain(`utxos:${holding}`);
    expect(calls).toContain(`outspend:${TXID_A}:0`);
  });

  it("C2, C34 (#246) — records an unconfirmed spend and fills it when a later scan sees it confirmed", async () => {
    const state = await firstScan();
    const unconfirmed = makePort({
      used: [holding],
      utxos: {},
      spent: {
        [`${TXID_A}:0`]: {
          txid: SPEND_TXID,
          blockHeight: null,
          blockTime: null,
        },
      },
    });

    await scan(unconfirmed.port, state.repository);

    expect(state.utxos[0]).toMatchObject({
      spentByTxid: SPEND_TXID,
      spentBlockHeight: null,
      spentBlockTime: null,
    });

    const confirmed = makePort({
      used: [holding],
      utxos: {},
      spent: {
        [`${TXID_A}:0`]: {
          txid: SPEND_TXID,
          blockHeight: SPEND_HEIGHT,
          blockTime: SPEND_TIME,
        },
      },
    });

    await scan(confirmed.port, state.repository);

    expect(state.utxos[0]).toMatchObject({
      spentByTxid: SPEND_TXID,
      spentBlockHeight: SPEND_HEIGHT,
      spentBlockTime: SPEND_TIME,
    });
    expect(confirmed.calls).toContain(`outspend:${TXID_A}:0`);
  });

  it("C3 (#246) — fills a row written before this change instead of reading it as unspent", async () => {
    const state = await firstScan();
    const legacy = { ...state.utxos[0] } as Record<string, unknown>;

    delete legacy.spentByTxid;
    delete legacy.spentBlockHeight;
    delete legacy.spentBlockTime;
    delete legacy.spentFeeSats;
    state.utxos[0] = legacy as unknown as ChainStateUtxo;

    const { port } = makePort({
      used: [holding],
      utxos: {},
      spent: {
        [`${TXID_A}:0`]: {
          txid: SPEND_TXID,
          blockHeight: SPEND_HEIGHT,
          blockTime: SPEND_TIME,
        },
      },
      fees: { [SPEND_TXID]: 1_000 },
    });

    await scan(port, state.repository);

    expect(state.utxos[0]).toMatchObject({
      spentByTxid: SPEND_TXID,
      spentBlockHeight: SPEND_HEIGHT,
      spentBlockTime: SPEND_TIME,
      spentFeeSats: 1_000,
    });
  });

  it("C6 (#246) — asks for one transaction's fee once and writes it on every row it spent", async () => {
    const { port: firstPort } = makePort({
      used: [holding],
      utxos: {
        [holding]: [
          {
            txid: TXID_A,
            vout: 0,
            valueSats: 40_000,
            blockHeight: 800_000,
            blockTime: 1_700_000_000_000,
          },
          {
            txid: TXID_B,
            vout: 1,
            valueSats: 30_000,
            blockHeight: 800_000,
            blockTime: 1_700_000_000_000,
          },
        ],
      },
    });
    const state = makeRepository();

    await scan(firstPort, state.repository);

    const spend = {
      txid: SPEND_TXID,
      blockHeight: SPEND_HEIGHT,
      blockTime: SPEND_TIME,
    };
    const { port, calls } = makePort({
      used: [holding],
      utxos: {},
      spent: {
        [`${TXID_A}:0`]: spend,
        [`${TXID_B}:1`]: spend,
      },
      fees: { [SPEND_TXID]: 1_000 },
    });

    await scan(port, state.repository);

    expect(
      calls.filter((call) => call === `transaction:${SPEND_TXID}`),
    ).toHaveLength(1);
    expect(state.utxos).toHaveLength(2);
    expect(state.utxos.every((row) => row.spentFeeSats === 1_000)).toBe(true);
  });

  it("C34 — a later write carrying null never erases a recorded fee", async () => {
    const state = await firstScan();
    const spend = {
      txid: SPEND_TXID,
      blockHeight: SPEND_HEIGHT,
      blockTime: SPEND_TIME,
    };
    const first = makePort({
      used: [holding],
      utxos: {},
      spent: { [`${TXID_A}:0`]: spend },
      fees: { [SPEND_TXID]: 1_000 },
    });

    await scan(first.port, state.repository);

    const second = makePort({
      used: [holding],
      utxos: { [holding]: [] },
      spent: {
        [`${TXID_A}:0`]: {
          txid: SPEND_TXID,
          blockHeight: null,
          blockTime: null,
        },
      },
    });

    await scan(second.port, state.repository);

    expect(state.utxos[0]?.spentFeeSats).toBe(1_000);
  });

  it("C37 — records nothing when the answer says the outpoint is unspent", async () => {
    const state = await firstScan();
    const { port, calls } = makePort({ used: [holding], utxos: {} });

    await scan(port, state.repository);

    expect(calls).toContain(`outspend:${TXID_A}:0`);
    expect(state.utxos[0]).toMatchObject({
      spentByTxid: null,
      spentBlockHeight: null,
      spentBlockTime: null,
      spentFeeSats: null,
    });
  });

  it("C1, C37 (#246) — asks nothing about an outpoint today's /utxo answer returned", async () => {
    const state = await firstScan();
    const { port, calls } = makePort({
      used: [holding],
      utxos: {
        [holding]: [
          {
            txid: TXID_A,
            vout: 0,
            valueSats: 120_000,
            blockHeight: 800_000,
            blockTime: 1_700_000_000_000,
          },
        ],
      },
    });

    await scan(port, state.repository);

    expect(calls).not.toContain(`outspend:${TXID_A}:0`);
  });

  it("C12 (#220) — a refused fee read keeps the rows it observed and names the code", async () => {
    const state = await firstScan();
    const { port, calls } = makePort({
      used: [holding],
      utxos: {},
      spent: {
        [`${TXID_A}:0`]: {
          txid: SPEND_TXID,
          blockHeight: SPEND_HEIGHT,
          blockTime: SPEND_TIME,
        },
      },
      failTransactionAt: SPEND_TXID,
    });

    const result = await scan(port, state.repository);

    expect(result.ok).toBe(true);
    expect(result.ok && result.code).toBe("CHAIN_TRANSACTION_NOT_FOUND");
    expect(state.utxos).toHaveLength(1);
    expect(state.utxos[0]?.spentByTxid).toBe(SPEND_TXID);
    expect(state.utxos[0]?.spentFeeSats).toBeNull();
    expect(calls).toContain(`transaction:${SPEND_TXID}`);
  });

  it("C12 (#220) — a refused outspend read keeps the rows it observed and names the code", async () => {
    const state = await firstScan();
    const { port, calls } = makePort({
      used: [holding],
      utxos: {},
      failOutspendAt: `${TXID_A}:0`,
    });

    const result = await scan(port, state.repository);

    expect(result.ok).toBe(true);
    expect(result.ok && result.code).toBe("CHAIN_UPSTREAM_ERROR");
    expect(state.utxos).toHaveLength(1);
    expect(state.utxos[0]?.spentByTxid).toBeNull();
    expect(state.utxos[0]?.spentFeeSats).toBeNull();
    expect(calls).toContain(`outspend:${TXID_A}:0`);
  });
});

describe("scanWallet: a history that spans more than one page", () => {
  const ADDRESS = EXTERNAL[0].address;

  const funding = (
    txid: string,
    valueSats: number,
    blockHeight: number | null,
    blockTime: number | null,
    address: string = ADDRESS,
  ): ChainHistoryTransaction => ({
    txid,
    blockHeight,
    blockTime,
    vin: [{ txid: EXTERNAL_TXID, vout: 0 }],
    vout: [{ n: 0, valueSats, address }],
  });

  const spending = (
    txid: string,
    spentTxid: string,
    blockHeight: number | null,
    blockTime: number | null,
  ): ChainHistoryTransaction => ({
    txid,
    blockHeight,
    blockTime,
    vin: [{ txid: spentTxid, vout: 0 }],
    vout: [{ n: 0, valueSats: 30_000, address: EXTERNAL_ADDRESS }],
  });

  it("C2, C13 (#263) — reads one chunk per answer and stores every output", async () => {
    const pages = [
      [
        spending(TXID_A, TXID_B, 700_030, 1_690_000_300_000),
        funding(TXID_B, 50_000, 700_020, 1_690_000_200_000),
      ],
      [funding(TXID_D, 30_000, 700_000, 1_690_000_000_000)],
    ];
    const { port, calls } = makePort({ pages: { [ADDRESS]: pages } });
    const { repository, utxos } = makeRepository();
    const result = await scan(port, repository);

    expect(result.ok && result.scan.utxoCount).toBe(2);
    expect(utxos).toHaveLength(2);
    expect(utxos[0]).toMatchObject({
      id: makeUtxoId({ walletId: WALLET_ID, txid: TXID_B, vout: 0 }),
      valueSats: 50_000,
      blockHeight: 700_020,
      blockTime: 1_690_000_200_000,
      spentByTxid: TXID_A,
      spentBlockHeight: 700_030,
      spentBlockTime: 1_690_000_300_000,
    });
    expect(utxos[1]).toMatchObject({
      id: makeUtxoId({ walletId: WALLET_ID, txid: TXID_D, vout: 0 }),
      valueSats: 30_000,
      blockHeight: 700_000,
      spentByTxid: null,
    });

    expect(calls.filter((call) => call === `history:${ADDRESS}`)).toHaveLength(
      1,
    );
    expect(calls.filter((call) => call.startsWith("tail:"))).toEqual([
      `tail:${ADDRESS}:${TXID_B}`,
    ]);
    expect(
      utxos.some((row) => row.txid === TXID_A || row.txid === TXID_B),
    ).toBe(true);
    expect(utxos.map((row) => row.txid)).not.toContain(EXTERNAL_TXID);
  });

  it("reads the spending transaction's fee once and never computes it", async () => {
    const pages = [
      [
        spending(TXID_A, TXID_B, 700_030, 1_690_000_300_000),
        funding(TXID_B, 50_000, 700_020, 1_690_000_200_000),
      ],
    ];
    const { port, calls } = makePort({
      pages: { [ADDRESS]: pages },
      fees: { [TXID_A]: 1_000 },
    });
    const { repository, utxos } = makeRepository();

    await scan(port, repository);

    expect(
      calls.filter((call) => call === `transaction:${TXID_A}`),
    ).toHaveLength(1);
    expect(utxos[0]?.spentFeeSats).toBe(1_000);
  });

  it("C27 — a mempool-only page marks the address used with null block fields", async () => {
    const pages = [
      [
        spending(TXID_A, TXID_B, null, null),
        funding(TXID_B, 50_000, null, null),
      ],
    ];
    const { port } = makePort({ pages: { [ADDRESS]: pages } });
    const { repository, addresses, utxos } = makeRepository();
    const result = await scan(port, repository);

    expect(addresses.find((row) => row.address === ADDRESS)?.used).toBe(true);
    expect(utxos[0]).toMatchObject({
      blockHeight: null,
      blockTime: null,
      spentByTxid: TXID_A,
      spentBlockHeight: null,
      spentBlockTime: null,
    });
    expect(result.ok && result.scan.chains.external.usedAddresses).toBe(1);
  });

  it("C12, C28 (#262) — a coinbase transaction's outputs are stored and its input records no spend", async () => {
    const coinbase: ChainHistoryTransaction = {
      txid: TXID_A,
      blockHeight: 800_100,
      blockTime: 1_700_100_000_000,
      vin: [{ txid: null, vout: null }],
      vout: [{ n: 0, valueSats: 312_500_000, address: ADDRESS }],
    };
    const { port, calls } = makePort({ pages: { [ADDRESS]: [[coinbase]] } });
    const { repository, utxos } = makeRepository();
    const result = await scan(port, repository);

    expect(utxos).toEqual([
      expect.objectContaining({
        id: makeUtxoId({ walletId: WALLET_ID, txid: TXID_A, vout: 0 }),
        valueSats: 312_500_000,
        spentByTxid: null,
        spentBlockHeight: null,
        spentBlockTime: null,
        spentFeeSats: null,
      }),
    ]);
    expect(calls.some((call) => call.startsWith("outspend:"))).toBe(false);
    expect(calls.some((call) => call.startsWith("transaction:"))).toBe(false);
    expect(result.ok && result.scan.utxoCount).toBe(1);
  });

  it("C12 (#220) — a repeated cursor's refusal keeps what answered and names the code", async () => {
    const page = [funding(TXID_C, 1_000, 900_000, 1_800_000_000_000)];
    const { port } = makePort({ used: [ADDRESS] });
    const repeating: ChainQueryPort = {
      ...port,
      history: async () => ({
        transactions: page,
        nextCursor: TXID_D,
        hasNextPage: true,
      }),
    };
    const { repository, addresses, utxos } = makeRepository();

    const result = await scan(repeating, repository);

    expect(result.ok).toBe(true);
    expect(result.ok && result.code).toBe("CHAIN_UPSTREAM_INVALID_PAYLOAD");
    expect(addresses).toHaveLength(DERIVED.length);
    expect(utxos).toHaveLength(1);
  });

  it("C12 (#220) — a refused history tail page keeps the walk's rows and its boundary state", async () => {
    const pages = [
      [
        spending(TXID_A, TXID_B, 700_030, 1_690_000_300_000),
        funding(TXID_B, 50_000, 700_020, 1_690_000_200_000),
      ],
      [funding(TXID_D, 30_000, 700_000, 1_690_000_000_000)],
    ];
    const { port } = makePort({
      pages: { [ADDRESS]: pages },
      failTailAt: ADDRESS,
    });
    const { repository, addresses, utxos } = makeRepository();

    const result = await scan(port, repository);

    expect(result.ok).toBe(true);
    expect(result.ok && result.code).toBe("CHAIN_HISTORY_LIMIT_EXCEEDED");
    expect(addresses).toHaveLength(DERIVED.length);
    expect(utxos.map((row) => row.id)).toContain(
      makeUtxoId({ walletId: WALLET_ID, txid: TXID_B, vout: 0 }),
    );
    expect(result.ok && result.walk.external.state).toBe(
      "limitReachedBoundaryUnused",
    );
  });

  it("C14 (#263) — a 'more' answer naming no cursor keeps the rows it observed", async () => {
    const page = [funding(TXID_C, 1_000, 900_000, 1_800_000_000_000)];
    const { port } = makePort({ used: [ADDRESS] });
    const impossible: ChainQueryPort = {
      ...port,
      history: async (_address, cursor) =>
        cursor === undefined
          ? { transactions: page, nextCursor: TXID_D, hasNextPage: true }
          : { transactions: page, nextCursor: null, hasNextPage: true },
    };
    const { repository, addresses, utxos } = makeRepository();

    const result = await scan(impossible, repository);

    expect(result.ok).toBe(true);
    expect(result.ok && result.code).toBe("CHAIN_UPSTREAM_INVALID_PAYLOAD");
    expect(addresses).toHaveLength(DERIVED.length);
    expect(utxos).toHaveLength(1);
  });

  it("C19 — reports the boundary state the address walk alone reached", async () => {
    const multiPage = makePort({
      pages: {
        [ADDRESS]: [
          [
            spending(TXID_A, TXID_B, 700_030, 1_690_000_300_000),
            funding(TXID_B, 50_000, 700_020, 1_690_000_200_000),
          ],
          [funding(TXID_D, 30_000, 700_000, 1_690_000_000_000)],
        ],
      },
    });
    const singlePage = makePort({ used: [ADDRESS] });
    const multi = makeRepository();
    const single = makeRepository();

    const first = await scan(multiPage.port, multi.repository);
    const second = await scan(singlePage.port, single.repository);

    expect(first.ok && first.scan.chains).toEqual(
      second.ok && second.scan.chains,
    );
    expect(first.ok && first.scan.chains.external.boundaryState).toBe(
      "limitReachedBoundaryUnused",
    );
  });

  it("C15 (#262) — writes one row for an outpoint both reads name", async () => {
    const output = {
      txid: TXID_A,
      vout: 0,
      valueSats: 120_000,
      blockHeight: 800_000,
      blockTime: 1_700_000_000_000,
    };
    const page = [funding(TXID_A, 120_000, 800_000, 1_700_000_000_000)];
    const { port, calls } = makePort({
      pages: { [ADDRESS]: [page] },
      utxos: { [ADDRESS]: [output] },
    });
    const { repository, utxos } = makeRepository();

    const result = await scan(port, repository);

    expect(calls).toContain(`utxos:${ADDRESS}`);
    expect(utxos).toHaveLength(1);
    expect(utxos[0]?.id).toBe(
      makeUtxoId({ walletId: WALLET_ID, txid: TXID_A, vout: 0 }),
    );
    expect(result.ok && result.scan.utxoCount).toBe(1);
  });

  it("C14 (#262) — a later scan keeps the recorded link and spend", async () => {
    const page = [funding(TXID_A, 120_000, 800_000, 1_700_000_000_000)];
    const first = makePort({ pages: { [ADDRESS]: [page] } });
    const state = makeRepository();

    await scan(first.port, state.repository);

    const [stored] = state.utxos;
    state.utxos[0] = {
      ...(stored as ChainStateUtxo),
      linkedEventId: "evt_receipt",
      spentByTxid: TXID_B,
      spentBlockHeight: 800_010,
      spentBlockTime: 1_700_000_060_000,
      spentFeeSats: 1_000,
    };

    const second = makePort({ pages: { [ADDRESS]: [page] } });

    await scan(second.port, state.repository);

    expect(state.utxos).toHaveLength(1);
    expect(state.utxos[0]).toMatchObject({
      linkedEventId: "evt_receipt",
      spentByTxid: TXID_B,
      spentBlockHeight: 800_010,
      spentBlockTime: 1_700_000_060_000,
      spentFeeSats: 1_000,
    });
  });

  it("reports every stored row, not only what this scan observed", async () => {
    const output = {
      txid: TXID_A,
      vout: 0,
      valueSats: 120_000,
      blockHeight: 800_000,
      blockTime: 1_700_000_000_000,
    };
    const first = makePort({ used: [ADDRESS], utxos: { [ADDRESS]: [output] } });
    const state = makeRepository();

    await scan(first.port, state.repository);

    const narrower = makePort({ used: [ADDRESS] });

    const result = await scan(narrower.port, state.repository);

    expect(state.utxos).toHaveLength(1);
    expect(result.ok && result.scan.utxoCount).toBe(1);
    expect(result.ok && result.scan.utxoCount).toBe(state.utxos.length);
  });

  it("C21 — pauses a refused page and continues the same walk", async () => {
    const pages = [
      [
        spending(TXID_A, TXID_B, 700_030, 1_690_000_300_000),
        funding(TXID_B, 50_000, 700_020, 1_690_000_200_000),
      ],
      [funding(TXID_D, 30_000, 700_000, 1_690_000_000_000)],
    ];
    const paced = makePort({
      pages: { [ADDRESS]: pages },
      rateLimit: { address: ADDRESS, retryAfterMs: 500, times: 2 },
    });
    const unpaced = makePort({ pages: { [ADDRESS]: pages } });
    const pacedState = makeRepository();
    const unpacedState = makeRepository();
    const waits: number[] = [];

    const result = await scan(paced.port, pacedState.repository, {
      wait: async (ms) => {
        waits.push(ms);
      },
    });
    const control = await scan(unpaced.port, unpacedState.repository);

    expect(waits).toEqual([500, 500]);
    expect(result).toEqual(control);
    expect(pacedState.utxos).toEqual(unpacedState.utxos);
  });
});
