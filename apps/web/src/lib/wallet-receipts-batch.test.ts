import "fake-indexeddb/auto";
import {
  LEDGER_EVENT_ID_NAMESPACE,
  makeLedgerEventId,
  type Source,
} from "@zk-sats/core";
import { makeDemoSource } from "@zk-sats/core/fixtures";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { resetPreferences, setCurrency } from "@/lib";
import {
  BLOCK_TIME,
  makeOutflow,
  makeUtxo,
  OLD_NOW,
  seedWallet,
  VALUE_SATS,
} from "../test/wallet-fixtures";
import {
  clear,
  clearChainState,
  clearSources,
  listAddresses,
  listEvents,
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
      },
      {
        sourceId: PASSPORT.id,
        sourceLabel: PASSPORT.label,
        settlementCurrency: "EUR",
        now: NOW,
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

  it("C18 — reads the currency preference when none is injected", async () => {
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
