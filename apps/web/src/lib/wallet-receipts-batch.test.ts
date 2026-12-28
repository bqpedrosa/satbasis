import "fake-indexeddb/auto";
import {
  LEDGER_EVENT_ID_NAMESPACE,
  makeLedgerEventId,
  type Source,
  unrealisedGain,
} from "@satbasis/core";
import { makeDemoSource } from "@satbasis/core/fixtures";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { resetPreferences, setCurrency } from "@/lib";
import { makeLedgerEvent, makePriceSeries } from "@/mocks";
import {
  BLOCK_TIME,
  makeOutflow,
  makeUtxo,
  OLD_NOW,
  seedProvenGap,
  seedWallet,
  VALUE_SATS,
} from "../test/wallet-fixtures";
import {
  clear,
  clearChainState,
  clearSources,
  listAddresses,
  listEvents,
  listGroups,
  listUtxos,
  recordWalletReceipts,
  upsertEvents,
  upsertSources,
} from "./db";
import { db } from "./db/client";
import {
  listWalletSources,
  runWalletReceiptsBatch,
} from "./wallet-receipts-batch";

const COLD = { id: "src_batch_cold", label: "Batch cold" };
const PASSPORT = { id: "src_batch_passport", label: "Batch passport" };
const EMPTY = { id: "src_batch_empty", label: "Batch empty" };
const ACCOUNT = { id: "src_batch_strike", label: "Batch strike" };

const TXID = "aa".repeat(32);
const OTHER_TXID = "bb".repeat(32);
const NOW = 1_700_100_000_000;
const SHARED_DESCRIPTOR = "shared-descriptor";

const receiptIdFor = (txid: string, vout = 0): string =>
  makeLedgerEventId(LEDGER_EVENT_ID_NAMESPACE.wallet, `${txid}:${vout}`);

const walletSource = (
  wallet: { id: string; label: string },
  overrides: Partial<Source> = {},
): Source =>
  makeDemoSource({
    id: wallet.id,
    kind: "wallet",
    label: wallet.label,
    ...overrides,
  });

const seedSources = async (sources: readonly Source[]): Promise<void> => {
  await upsertSources(sources);
};

beforeEach(async () => {
  await db.open();
  await clear();
  await clearChainState();
  await clearSources();
});

afterEach(() => {
  vi.restoreAllMocks();
  resetPreferences();
});

describe("runWalletReceiptsBatch", () => {
  it("C1, C5, C8 — runs one pass per wallet, in order, waiting for each to resolve", async () => {
    const order: string[] = [];
    const calls: unknown[] = [];

    await seedWallet(COLD.id, [makeUtxo(COLD.id, TXID, 0)]);
    await seedWallet(PASSPORT.id, [makeUtxo(PASSPORT.id, OTHER_TXID, 0)]);

    const failures = await runWalletReceiptsBatch({
      wallets: [COLD, PASSPORT],
      now: NOW,
      currency: () => "EUR",
      receipts: async (options) => {
        calls.push(options);
        order.push(`start:${options.sourceId}`);
        const written = await recordWalletReceipts(options);
        order.push(`end:${options.sourceId}`);

        return written;
      },
    });

    expect(failures).toEqual([]);
    expect(order).toEqual([
      `start:${COLD.id}`,
      `end:${COLD.id}`,
      `start:${PASSPORT.id}`,
      `end:${PASSPORT.id}`,
    ]);
    expect(calls).toEqual([
      {
        sourceId: COLD.id,
        sourceLabel: COLD.label,
        settlementCurrency: "EUR",
        now: NOW,
        walletSources: [],
      },
      {
        sourceId: PASSPORT.id,
        sourceLabel: PASSPORT.label,
        settlementCurrency: "EUR",
        now: NOW,
        walletSources: [],
      },
    ]);

    const events = await listEvents();

    expect(events).toHaveLength(2);
    expect(events).toContainEqual(
      expect.objectContaining({
        id: receiptIdFor(TXID),
        sourceId: COLD.id,
        sourceLabel: COLD.label,
      }),
    );
    expect(events).toContainEqual(
      expect.objectContaining({
        id: receiptIdFor(OTHER_TXID),
        sourceId: PASSPORT.id,
        sourceLabel: PASSPORT.label,
      }),
    );
  });

  it("C2, C4 — stamps the single now on a created receipt, a replaced one and the outflow", async () => {
    const outflow = makeOutflow();

    await seedWallet(COLD.id, [
      makeUtxo(COLD.id, TXID, 0, { blockTime: BLOCK_TIME - 10 * 86_400_000 }),
    ]);
    await seedWallet(PASSPORT.id, [
      makeUtxo(PASSPORT.id, OTHER_TXID, 0, {
        valueSats: VALUE_SATS,
        blockTime: BLOCK_TIME,
      }),
    ]);
    await recordWalletReceipts({
      sourceId: PASSPORT.id,
      sourceLabel: PASSPORT.label,
      settlementCurrency: "USD",
      now: OLD_NOW,
      walletSources: [],
    });
    await upsertEvents([outflow]);

    const failures = await runWalletReceiptsBatch({
      wallets: [COLD, PASSPORT],
      now: NOW,
    });
    const events = await listEvents();

    expect(failures).toEqual([]);
    expect(events.every((event) => event.updatedAt === NOW)).toBe(true);
    expect(events).toContainEqual(
      expect.objectContaining({
        id: receiptIdFor(OTHER_TXID),
        type: "selfTransferIn",
        pairingStatus: "paired",
        pairedEventId: outflow.id,
        updatedAt: NOW,
      }),
    );
    expect(events).toContainEqual({
      ...outflow,
      pairingStatus: "paired",
      pairedEventId: receiptIdFor(OTHER_TXID),
      updatedAt: NOW,
    });
  });

  it("C6 — leaves an outflow with no candidate pending and writes no unpaired", async () => {
    const outflow = makeOutflow({ occurredAt: BLOCK_TIME - 86_400_000 - 1 });

    await seedWallet(COLD.id, [makeUtxo(COLD.id, TXID, 0)]);
    await upsertEvents([outflow]);

    await runWalletReceiptsBatch({ wallets: [COLD], now: NOW });

    const events = await listEvents();

    expect(events).toContainEqual(outflow);
    expect(
      events.some(
        (event) =>
          "pairingStatus" in event && event.pairingStatus === "unpaired",
      ),
    ).toBe(false);
  });

  it("#200 C12 — applies the unpaired pass from the statement-import batch", async () => {
    const outflow = makeOutflow();

    await seedProvenGap(COLD.id);
    await seedSources([walletSource(COLD, { lastSyncedAt: NOW })]);
    await upsertEvents([outflow]);

    await runWalletReceiptsBatch({ wallets: [COLD], now: NOW });

    expect(await listEvents()).toContainEqual({
      ...outflow,
      pairingStatus: "unpaired",
      updatedAt: NOW,
    });
  });

  it("C10, C12 — isolates a failed pass, keeps its ledger and runs the next wallet", async () => {
    await seedWallet(COLD.id, [makeUtxo(COLD.id, TXID, 0)]);
    await seedWallet(PASSPORT.id, [makeUtxo(PASSPORT.id, OTHER_TXID, 0)]);

    vi.spyOn(db.events, "put").mockRejectedValueOnce(
      new Error("quota exceeded"),
    );

    const failures = await runWalletReceiptsBatch({
      wallets: [COLD, PASSPORT],
      now: NOW,
    });

    expect(failures).toEqual([{ sourceId: COLD.id, label: COLD.label }]);
    expect(
      (await listEvents()).filter((event) => event.sourceId === COLD.id),
    ).toEqual([]);
    expect((await listUtxos(COLD.id))[0]?.linkedEventId).toBeNull();
    expect(await listEvents()).toContainEqual(
      expect.objectContaining({
        id: receiptIdFor(OTHER_TXID),
        sourceId: PASSPORT.id,
      }),
    );
    expect((await listUtxos(PASSPORT.id))[0]?.linkedEventId).toBe(
      receiptIdFor(OTHER_TXID),
    );
  });

  it("C15 — a second batch over the same wallets writes nothing", async () => {
    await seedWallet(COLD.id, [makeUtxo(COLD.id, TXID, 0)]);
    await seedWallet(PASSPORT.id, [makeUtxo(PASSPORT.id, OTHER_TXID, 0)]);
    await runWalletReceiptsBatch({ wallets: [COLD, PASSPORT], now: NOW });

    const events = await listEvents();
    const rows = await listUtxos(COLD.id);

    await runWalletReceiptsBatch({
      wallets: [COLD, PASSPORT],
      now: NOW + 60_000,
    });

    expect(await listEvents()).toEqual(events);
    expect(await listUtxos(COLD.id)).toEqual(rows);
  });

  it("C18 — reads the currency once and keeps the receipt's currency after the preference moves", async () => {
    const currency = vi.fn(() => "EUR" as const);

    await seedWallet(COLD.id, [makeUtxo(COLD.id, TXID, 0)]);
    await seedWallet(PASSPORT.id, [makeUtxo(PASSPORT.id, OTHER_TXID, 0)]);

    await runWalletReceiptsBatch({
      wallets: [COLD, PASSPORT],
      now: NOW,
      currency,
    });

    expect(currency).toHaveBeenCalledTimes(1);
    expect(
      (await listEvents()).every((event) => event.settlementCurrency === "EUR"),
    ).toBe(true);

    setCurrency("USD");
    await runWalletReceiptsBatch({ wallets: [COLD, PASSPORT], now: NOW + 1 });

    expect(
      (await listEvents()).every(
        (event) =>
          event.settlementCurrency === "EUR" && event.updatedAt === NOW,
      ),
    ).toBe(true);
  });

  it("C18 — reads the valuation currency when none is injected", async () => {
    setCurrency("EUR");
    await seedWallet(COLD.id, [makeUtxo(COLD.id, TXID, 0)]);

    await runWalletReceiptsBatch({ wallets: [COLD], now: NOW });

    expect(await listEvents()).toContainEqual(
      expect.objectContaining({
        id: receiptIdFor(TXID),
        settlementCurrency: "EUR",
      }),
    );
  });

  it("stamps a receipt in the currency the log records under a different preference", async () => {
    await upsertEvents([
      makeLedgerEvent({
        id: "evt_eur",
        settlementCurrency: "EUR",
        sats: 1_000_000,
        amountMinor: 20_000,
      }),
    ]);
    await seedWallet(COLD.id, [makeUtxo(COLD.id, TXID, 0)]);
    setCurrency("USD");

    const failures = await runWalletReceiptsBatch({
      wallets: [COLD],
      now: NOW,
    });
    const events = await listEvents();

    expect(failures).toEqual([]);
    expect(events).toContainEqual(
      expect.objectContaining({
        id: receiptIdFor(TXID),
        settlementCurrency: "EUR",
      }),
    );

    const gain = unrealisedGain(
      events,
      makePriceSeries({ currency: "EUR" }),
      await listGroups(),
    );

    expect(gain.comparability).toEqual({ kind: "comparable" });
    expect(gain.gain?.gainMinor).toEqual(expect.any(Number));
  });

  it("C7 — queries no chain and writes no observation beside the link", async () => {
    const output = makeUtxo(COLD.id, TXID, 0);
    const fetchSpy = vi.spyOn(globalThis, "fetch");

    await seedWallet(COLD.id, [output]);

    const addresses = await listAddresses(COLD.id);

    await runWalletReceiptsBatch({ wallets: [COLD], now: NOW });

    expect(fetchSpy).not.toHaveBeenCalled();
    expect(await listAddresses(COLD.id)).toEqual(addresses);
    expect(await listUtxos(COLD.id)).toEqual([
      { ...output, linkedEventId: receiptIdFor(TXID) },
    ]);
  });

  it("C9 — lists only wallet sources and passes every one, whatever its status", async () => {
    await seedSources([
      walletSource(COLD),
      walletSource(PASSPORT, {
        status: "error",
        lastError: "CHAIN_UPSTREAM_TIMEOUT",
      }),
      walletSource(EMPTY),
      makeDemoSource({
        id: ACCOUNT.id,
        kind: "strike",
        label: ACCOUNT.label,
      }),
    ]);
    await seedWallet(PASSPORT.id, [makeUtxo(PASSPORT.id, TXID, 0)]);

    const wallets = await listWalletSources();

    expect(wallets.map((wallet) => wallet.id)).toEqual([
      COLD.id,
      EMPTY.id,
      PASSPORT.id,
    ]);

    const failures = await runWalletReceiptsBatch({ wallets, now: NOW });

    expect(failures).toEqual([]);
    expect(await listEvents()).toContainEqual(
      expect.objectContaining({
        id: receiptIdFor(TXID),
        sourceId: PASSPORT.id,
      }),
    );
  });

  it("C8 — a second wallet over the same outpoint writes no second event", async () => {
    await seedWallet(COLD.id, [makeUtxo(COLD.id, TXID, 0)]);
    await seedWallet(PASSPORT.id, [makeUtxo(PASSPORT.id, TXID, 0)]);

    const failures = await runWalletReceiptsBatch({
      wallets: [COLD, PASSPORT],
      now: NOW,
    });
    const events = await listEvents();

    expect(failures).toEqual([]);
    expect(events).toHaveLength(1);
    expect(events[0]).toMatchObject({
      id: receiptIdFor(TXID),
      sourceId: COLD.id,
      sourceLabel: COLD.label,
    });
  });
});

describe("runWalletReceiptsBatch: the descriptor group", () => {
  it("C42 — reads the group once and gives it to every pass", async () => {
    const reads: number[] = [];
    const seen: unknown[] = [];
    const descriptors = [
      { sourceId: COLD.id, descriptor: SHARED_DESCRIPTOR, createdAt: 1 },
      { sourceId: PASSPORT.id, descriptor: SHARED_DESCRIPTOR, createdAt: 2 },
    ];

    const failures = await runWalletReceiptsBatch({
      wallets: [COLD, PASSPORT],
      now: NOW,
      descriptors: async () => {
        reads.push(1);
        return descriptors;
      },
      receipts: async (options) => {
        seen.push(options.walletSources);
        return 0;
      },
    });

    expect(failures).toEqual([]);
    expect(reads).toHaveLength(1);
    expect(seen).toEqual([descriptors, descriptors]);
  });

  it("C15 — reports every wallet whose pass did not run when the group read fails", async () => {
    const receipts = vi.fn(async () => 0);

    const failures = await runWalletReceiptsBatch({
      wallets: [COLD, PASSPORT],
      now: NOW,
      descriptors: async () => {
        throw new Error("storage blocked");
      },
      receipts,
    });

    expect(failures).toEqual([
      { sourceId: COLD.id, label: COLD.label },
      { sourceId: PASSPORT.id, label: PASSPORT.label },
    ]);
    expect(receipts).not.toHaveBeenCalled();
  });

  it("C4, C6 — passes no fee and constructs no chain port", async () => {
    let options: unknown = null;

    await runWalletReceiptsBatch({
      wallets: [COLD],
      now: NOW,
      receipts: async (input) => {
        options = input;
        return 0;
      },
    });

    expect(options).not.toBeNull();
    expect(Object.hasOwn(options as object, "spendFees")).toBe(false);
    expect(Object.hasOwn(options as object, "port")).toBe(false);
  });
});
