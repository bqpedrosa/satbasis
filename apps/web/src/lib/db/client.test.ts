import "fake-indexeddb/auto";
import {
  type AcquisitionEvent,
  LEDGER_EVENT_ID_NAMESPACE,
  makeLedgerEventId,
  type Source,
  type StrikeCsvDeposit,
} from "@satbasis/core";
import Dexie from "dexie";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  ADDRESSES_STORE,
  COVERAGE_STORE,
  DATABASE_NAME,
  DELETED_EVENTS_STORE,
  DEMO_DATABASE_NAME,
  DEPOSITS_STORE,
  db,
  EVENTS_STORE,
  EVENTS_STORE_WITH_SOURCE_INDEX,
  FX_SERIES_STORE,
  PRICES_STORE,
  RECONCILIATIONS_STORE,
  SOURCES_STORE,
  STATEMENTS_STORE,
  STRIKE_KEYS_STORE,
  TRANSFER_GROUPS_STORE,
  UTXOS_STORE,
} from "./client";

const makeAcquisition = (id: string): AcquisitionEvent => ({
  id,
  type: "acquisition",
  occurredAt: 100,
  updatedAt: 100,
  settlementCurrency: "USD",
  sats: 1_000,
  feeSats: null,
  description: null,
  note: null,
  sourceId: null,
  sourceLabel: null,
  counterparty: null,
  externalId: null,
  txid: null,
  amountMinor: 1_000,
  basisProvenance: "recorded",
  classification: null,
});

const makeDeposit = (transactionId: string): StrikeCsvDeposit => ({
  transactionId,
  occurredAt: 100,
  settlementCurrency: "USD",
  amountMinor: 1_000,
});

const makeSource = (id: string): Source => ({
  id,
  createdAt: 100,
  updatedAt: 100,
  kind: "strike",
  label: "Strike",
  status: "active",
  lastSyncedAt: 100,
  lastError: null,
});

const STORE_LADDER: readonly Record<string, string>[] = [
  { events: EVENTS_STORE, deposits: DEPOSITS_STORE },
  {
    events: EVENTS_STORE,
    deposits: DEPOSITS_STORE,
    sources: SOURCES_STORE,
  },
  {
    events: EVENTS_STORE,
    deposits: DEPOSITS_STORE,
    sources: SOURCES_STORE,
    "strike-keys": STRIKE_KEYS_STORE,
  },
  {
    events: EVENTS_STORE,
    deposits: DEPOSITS_STORE,
    sources: SOURCES_STORE,
    "strike-keys": STRIKE_KEYS_STORE,
    addresses: ADDRESSES_STORE,
    utxos: UTXOS_STORE,
  },
  {
    events: EVENTS_STORE,
    deposits: DEPOSITS_STORE,
    sources: SOURCES_STORE,
    "strike-keys": STRIKE_KEYS_STORE,
    addresses: ADDRESSES_STORE,
    utxos: UTXOS_STORE,
    "transfer-groups": TRANSFER_GROUPS_STORE,
  },
  {
    events: EVENTS_STORE,
    deposits: DEPOSITS_STORE,
    sources: SOURCES_STORE,
    "strike-keys": STRIKE_KEYS_STORE,
    addresses: ADDRESSES_STORE,
    utxos: UTXOS_STORE,
    "transfer-groups": TRANSFER_GROUPS_STORE,
  },
  {
    events: EVENTS_STORE,
    deposits: DEPOSITS_STORE,
    sources: SOURCES_STORE,
    "strike-keys": STRIKE_KEYS_STORE,
    addresses: ADDRESSES_STORE,
    utxos: UTXOS_STORE,
    "transfer-groups": TRANSFER_GROUPS_STORE,
    "deleted-events": DELETED_EVENTS_STORE,
  },
  {
    events: EVENTS_STORE,
    deposits: DEPOSITS_STORE,
    sources: SOURCES_STORE,
    "strike-keys": STRIKE_KEYS_STORE,
    addresses: ADDRESSES_STORE,
    utxos: UTXOS_STORE,
    "transfer-groups": TRANSFER_GROUPS_STORE,
    "deleted-events": DELETED_EVENTS_STORE,
    statements: STATEMENTS_STORE,
  },
  {
    events: EVENTS_STORE,
    deposits: DEPOSITS_STORE,
    sources: SOURCES_STORE,
    "strike-keys": STRIKE_KEYS_STORE,
    addresses: ADDRESSES_STORE,
    utxos: UTXOS_STORE,
    "transfer-groups": TRANSFER_GROUPS_STORE,
    "deleted-events": DELETED_EVENTS_STORE,
    statements: STATEMENTS_STORE,
    prices: PRICES_STORE,
  },
  {
    events: EVENTS_STORE,
    deposits: DEPOSITS_STORE,
    sources: SOURCES_STORE,
    "strike-keys": STRIKE_KEYS_STORE,
    addresses: ADDRESSES_STORE,
    utxos: UTXOS_STORE,
    "transfer-groups": TRANSFER_GROUPS_STORE,
    "deleted-events": DELETED_EVENTS_STORE,
    statements: STATEMENTS_STORE,
    prices: PRICES_STORE,
    coverage: COVERAGE_STORE,
  },
  {
    events: EVENTS_STORE,
    deposits: DEPOSITS_STORE,
    sources: SOURCES_STORE,
    "strike-keys": STRIKE_KEYS_STORE,
    addresses: ADDRESSES_STORE,
    utxos: UTXOS_STORE,
    "transfer-groups": TRANSFER_GROUPS_STORE,
    "deleted-events": DELETED_EVENTS_STORE,
    statements: STATEMENTS_STORE,
    prices: PRICES_STORE,
    coverage: COVERAGE_STORE,
    reconciliations: RECONCILIATIONS_STORE,
  },
  {
    events: EVENTS_STORE,
    deposits: DEPOSITS_STORE,
    sources: SOURCES_STORE,
    "strike-keys": STRIKE_KEYS_STORE,
    addresses: ADDRESSES_STORE,
    utxos: UTXOS_STORE,
    "transfer-groups": TRANSFER_GROUPS_STORE,
    "deleted-events": DELETED_EVENTS_STORE,
    statements: STATEMENTS_STORE,
    prices: PRICES_STORE,
    coverage: COVERAGE_STORE,
    reconciliations: RECONCILIATIONS_STORE,
    "fx-series": FX_SERIES_STORE,
  },
];

const openAtVersion = async (throughVersion: number): Promise<Dexie> => {
  const database = new Dexie(DATABASE_NAME);

  for (let version = 1; version <= throughVersion; version += 1) {
    database.version(version).stores(STORE_LADDER[version - 1]);
  }

  await database.open();

  return database;
};

type SeededRow = {
  store: string;
  key: string | string[];
  row: Record<string, unknown>;
};

const storeKey = (
  store: string,
  row: Record<string, unknown>,
): string | string[] => {
  if (store === "statements") {
    return [row.sourceId as string, row.fileName as string];
  }

  if (store === "prices") {
    return row.currency as string;
  }

  if (store === "fx-series") {
    return [row.baseCurrency as string, row.quoteCurrency as string];
  }

  return (row.id ?? row.transactionId ?? row.sourceId) as string;
};

const STORE_ROWS: Record<string, (suffix: string) => Record<string, unknown>> =
  {
    events: (suffix) => makeAcquisition(`evt_${suffix}`),
    deposits: (suffix) => makeDeposit(`txn_${suffix}`),
    sources: (suffix) => makeSource(`src_${suffix}`),
    "strike-keys": (suffix) => ({
      sourceId: `src_${suffix}`,
      key: `${suffix}-exchange-key`,
    }),
    addresses: (suffix) => ({
      id: `addr_${suffix}`,
      walletId: `src_${suffix}`,
      chain: 0,
      index: 0,
      address: `bc1q${suffix.replaceAll("_", "")}`,
      derivationPath: "m/84'/0'/0'/0/0",
      used: false,
    }),
    utxos: (suffix) => ({
      id: `utxo_${suffix}`,
      walletId: `src_${suffix}`,
      addressId: `addr_${suffix}`,
      txid: `tx_${suffix}`,
      vout: 0,
      valueSats: 1_000,
      blockHeight: 800_000,
      blockTime: 1_700_000_000_000,
      linkedEventId: null,
      spentByTxid: null,
      spentBlockHeight: null,
      spentBlockTime: null,
      spentFeeSats: null,
    }),
    "transfer-groups": (suffix) => ({
      id: `grp_${suffix}`,
      createdAt: 100,
      updatedAt: 100,
      outflowEventIds: [`evt_${suffix}_out`],
      inflowEventIds: [`evt_${suffix}_in`],
      redecidedInflowIds: [],
    }),
    "deleted-events": (suffix) => ({
      id: `evt_${suffix}_deleted`,
      deletedAt: 120,
    }),
    statements: (suffix) => ({
      sourceId: `src_${suffix}`,
      fileName: `${suffix}.csv`,
      format: "strike",
      importedAt: 1_760_000_000_000,
      period: { from: 1_757_000_000_000, to: 1_759_000_000_000 },
      unrecognisedRows: [],
    }),
    prices: () => ({
      currency: "USD",
      points: [{ timestamp: 100, price: 90_000 }],
      fetchedAt: 100,
      spotTimestamp: 100,
    }),
    coverage: (suffix) => ({
      id: `src_${suffix}:0`,
      walletId: `src_${suffix}`,
      chain: 0,
      coveredAt: 1_760_000_000_000,
    }),
    reconciliations: (suffix) => ({
      sourceId: `src_${suffix}`,
      checkedAt: 1_760_000_000_000,
      ledgerSats: 100_000,
      currentSats: 100_000,
      pendingSats: 0,
      reservedSats: 0,
      outgoingSats: 0,
      availableSats: 100_000,
      stacks: [],
      exchangeDeposits: [],
    }),
    "fx-series": () => ({
      baseCurrency: "EUR",
      quoteCurrency: "USD",
      points: [{ timestamp: 100, rate: 1.1 }],
      fetchedAt: 100,
    }),
  };

const seedEveryStore = async (
  database: Dexie,
  suffix: string,
  stores: readonly string[],
  overrides: Record<string, readonly Record<string, unknown>[]> = {},
): Promise<SeededRow[]> => {
  const seeded: SeededRow[] = [];

  for (const store of stores) {
    const rows = overrides[store] ?? [STORE_ROWS[store](suffix)];

    await database.table(store).bulkPut(rows);

    for (const row of rows) {
      seeded.push({ store, key: storeKey(store, row), row });
    }
  }

  return seeded;
};

const expectEveryStoreSurvived = async (
  seeded: readonly SeededRow[],
): Promise<void> => {
  for (const { store, key, row } of seeded) {
    expect(await db.table(store).get(key)).toEqual(row);
  }
};

describe("ledger database schema", () => {
  it("declares version 13 with the events, deposits, sources, strike-keys, addresses, utxos, transfer-groups, deleted-events, statements, prices, coverage, reconciliations and fx-series stores", () => {
    expect(db.verno).toBe(13);
    expect(db.events.schema.primKey.name).toBe("id");
    expect(db.deposits.schema.primKey.name).toBe("transactionId");
    expect(db.sources.schema.primKey.name).toBe("id");
    expect(db["strike-keys"].schema.primKey.name).toBe(STRIKE_KEYS_STORE);
    expect(db.addresses.schema.primKey.name).toBe("id");
    expect(db.utxos.schema.primKey.name).toBe("id");
    expect(db["transfer-groups"].schema.primKey.name).toBe(
      TRANSFER_GROUPS_STORE,
    );
    expect(db["deleted-events"].schema.primKey.name).toBe(DELETED_EVENTS_STORE);
    expect(db.statements.schema.primKey.keyPath).toEqual([
      "sourceId",
      "fileName",
    ]);
    expect(db.prices.schema.primKey.name).toBe(PRICES_STORE);
    expect(db.coverage.schema.primKey.name).toBe("id");
    expect(db.reconciliations.schema.primKey.name).toBe(RECONCILIATIONS_STORE);
    expect(db.table("fx-series").schema.primKey.keyPath).toEqual([
      "baseCurrency",
      "quoteCurrency",
    ]);
  });

  it("indexes events by sourceId then occurredAt then id, by occurredAt then id, by type then occurredAt then id, and by txid", () => {
    const indexes = db.events.schema.indexes.map((index) => index.name).sort();

    expect(indexes).toEqual(
      [
        "[sourceId+occurredAt+id]",
        "[occurredAt+id]",
        "[type+occurredAt+id]",
        "txid",
      ].sort(),
    );
  });

  it("indexes addresses by walletId and address", () => {
    const indexes = db.addresses.schema.indexes
      .map((index) => index.name)
      .sort();

    expect(indexes).toEqual(["address", "walletId"].sort());
  });

  it("indexes utxos by walletId, addressId and linkedEventId", () => {
    const indexes = db.utxos.schema.indexes.map((index) => index.name).sort();

    expect(indexes).toEqual(["addressId", "linkedEventId", "walletId"].sort());
  });

  it("repeats every store the earlier versions declared beside the new one", () => {
    const declared = db.tables.map((table) => table.name).sort();

    expect(declared).toEqual([
      "addresses",
      "coverage",
      "deleted-events",
      "deposits",
      "events",
      "fx-series",
      "prices",
      "reconciliations",
      "sources",
      "statements",
      "strike-keys",
      "transfer-groups",
      "utxos",
    ]);
    expect(db.table("events").schema.primKey.name).toBe("id");
    expect(db.table("deposits").schema.primKey.name).toBe("transactionId");
    expect(db.table("sources").schema.primKey.name).toBe("id");
    expect(db.table("strike-keys").schema.primKey.name).toBe("sourceId");
  });

  it("declares the new stores with the strings the contract keys them by", () => {
    expect(EVENTS_STORE_WITH_SOURCE_INDEX).toBe(
      "id, [sourceId+occurredAt+id], [occurredAt+id], [type+occurredAt+id], txid",
    );
    expect(ADDRESSES_STORE).toBe("id, walletId, address");
    expect(UTXOS_STORE).toBe("id, walletId, addressId, linkedEventId");
    expect(TRANSFER_GROUPS_STORE).toBe("id");
    expect(DELETED_EVENTS_STORE).toBe("id");
    expect(STATEMENTS_STORE).toBe("[sourceId+fileName]");
    expect(PRICES_STORE).toBe("currency");
    expect(COVERAGE_STORE).toBe("id, walletId");
    expect(RECONCILIATIONS_STORE).toBe("sourceId");
    expect(FX_SERIES_STORE).toBe("[baseCurrency+quoteCurrency]");
  });

  it("keeps the database name that holds the stored ledger", () => {
    expect(DATABASE_NAME).toBe("zk-sats");
  });

  it("upgrades a version-1 database without losing events or deposits", async () => {
    db.close();
    await Dexie.delete(DATABASE_NAME);

    const versionOne = await openAtVersion(1);

    const event = makeAcquisition("evt_version_one");
    const deposit = makeDeposit("txn_version_one");

    await versionOne.table("events").put(event);
    await versionOne.table("deposits").put(deposit);
    versionOne.close();

    await db.open();

    expect(db.verno).toBe(13);
    expect(await db.events.get(event.id)).toEqual(event);
    expect(await db.deposits.get(deposit.transactionId)).toEqual(deposit);
    expect(await db.sources.toArray()).toEqual([]);
    expect(await db["strike-keys"].toArray()).toEqual([]);
    expect(await db.addresses.toArray()).toEqual([]);
    expect(await db.utxos.toArray()).toEqual([]);
    expect(await db["transfer-groups"].toArray()).toEqual([]);
  });

  it("upgrades a version-3 database that was upgraded from version 1, keeping every store", async () => {
    db.close();
    await Dexie.delete(DATABASE_NAME);

    const versionOne = await openAtVersion(1);
    versionOne.close();

    const versionThree = await openAtVersion(3);

    expect(versionThree.verno).toBe(3);

    const event = makeAcquisition("evt_upgraded_three");
    const deposit = makeDeposit("txn_upgraded_three");
    const source = makeSource("src_upgraded_three");
    const strikeKey = { sourceId: "src_upgraded_three", key: "v3-brand-key" };

    await versionThree.table("events").put(event);
    await versionThree.table("deposits").put(deposit);
    await versionThree.table("sources").put(source);
    await versionThree.table("strike-keys").put(strikeKey);
    versionThree.close();

    await db.open();

    expect(db.verno).toBe(13);
    expect(await db.events.get(event.id)).toEqual(event);
    expect(await db.deposits.get(deposit.transactionId)).toEqual(deposit);
    expect(await db.sources.get(source.id)).toEqual(source);
    expect(await db["strike-keys"].get(strikeKey.sourceId)).toEqual(strikeKey);
    expect(await db.addresses.toArray()).toEqual([]);
    expect(await db.utxos.toArray()).toEqual([]);
    expect(await db["transfer-groups"].toArray()).toEqual([]);
  });

  it("upgrades a version-2 database without losing events, deposits or sources", async () => {
    db.close();
    await Dexie.delete(DATABASE_NAME);

    const versionTwo = await openAtVersion(2);

    const event = makeAcquisition("evt_version_two");
    const deposit = makeDeposit("txn_version_two");
    const source = makeSource("src_version_two");

    await versionTwo.table("events").put(event);
    await versionTwo.table("deposits").put(deposit);
    await versionTwo.table("sources").put(source);
    versionTwo.close();

    await db.open();

    expect(db.verno).toBe(13);
    expect(await db.events.get(event.id)).toEqual(event);
    expect(await db.deposits.get(deposit.transactionId)).toEqual(deposit);
    expect(await db.sources.get(source.id)).toEqual(source);
    expect(await db["strike-keys"].toArray()).toEqual([]);
    expect(await db.addresses.toArray()).toEqual([]);
    expect(await db.utxos.toArray()).toEqual([]);
    expect(await db["transfer-groups"].toArray()).toEqual([]);
  });

  it("upgrades a version-3 database without losing a row of any of its four stores", async () => {
    db.close();
    await Dexie.delete(DATABASE_NAME);

    const versionThree = await openAtVersion(3);

    const event = makeAcquisition("evt_version_three");
    const deposit = makeDeposit("txn_version_three");
    const source = makeSource("src_version_three");
    const strikeKey = { sourceId: "src_version_three", key: "v3-exchange-key" };

    await versionThree.table("events").put(event);
    await versionThree.table("deposits").put(deposit);
    await versionThree.table("sources").put(source);
    await versionThree.table("strike-keys").put(strikeKey);
    versionThree.close();

    await db.open();

    expect(db.verno).toBe(13);
    expect(await db.events.get(event.id)).toEqual(event);
    expect(await db.deposits.get(deposit.transactionId)).toEqual(deposit);
    expect(await db.sources.get(source.id)).toEqual(source);
    expect(await db["strike-keys"].get(strikeKey.sourceId)).toEqual(strikeKey);
    expect(await db.addresses.toArray()).toEqual([]);
    expect(await db.utxos.toArray()).toEqual([]);
    expect(await db["transfer-groups"].toArray()).toEqual([]);
  });

  it("upgrades a version-4 database without losing a row of any of its six stores", async () => {
    db.close();
    await Dexie.delete(DATABASE_NAME);

    const versionFour = await openAtVersion(4);
    const seeded = await seedEveryStore(versionFour, "version_four", [
      "events",
      "deposits",
      "sources",
      "strike-keys",
      "addresses",
      "utxos",
    ]);

    versionFour.close();

    await db.open();

    expect(db.verno).toBe(13);
    await expectEveryStoreSurvived(seeded);
    expect(db.table("transfer-groups")).toBeDefined();
    expect(await db["transfer-groups"].toArray()).toEqual([]);
  });

  it("upgrades a version-5 database, rewriting the sats of its unpaired wallet-spend outflow", async () => {
    db.close();
    await Dexie.delete(DATABASE_NAME);

    const versionFive = await openAtVersion(5);

    const walletId = "src_version_five";
    const spendTxid = "e5".repeat(32);
    const addressId = "addr_version_five";
    const spentRow = {
      id: "utxo_version_five_spent",
      walletId,
      addressId,
      txid: "e6".repeat(32),
      vout: 0,
      valueSats: 120_000,
      blockHeight: 800_000,
      blockTime: 1_700_000_000_000,
      linkedEventId: null,
      spentByTxid: spendTxid,
      spentBlockHeight: 800_010,
      spentBlockTime: 1_700_000_060_000,
      spentFeeSats: 1_000,
    };
    const changeRow = {
      id: "utxo_version_five_change",
      walletId,
      addressId,
      txid: spendTxid,
      vout: 1,
      valueSats: 69_000,
      blockHeight: 800_010,
      blockTime: 1_700_000_060_000,
      linkedEventId: null,
      spentByTxid: null,
      spentBlockHeight: null,
      spentBlockTime: null,
      spentFeeSats: null,
    };
    const externalId = `${walletId}:${spendTxid}`;
    const outflow = {
      id: makeLedgerEventId(LEDGER_EVENT_ID_NAMESPACE.walletSpend, externalId),
      type: "selfTransferOut" as const,
      occurredAt: 1_700_000_060_000,
      updatedAt: 1_600_000_000_000,
      settlementCurrency: "USD" as const,
      sats: 120_000,
      feeSats: 1_000,
      description: null,
      note: null,
      sourceId: walletId,
      sourceLabel: "Version five wallet",
      counterparty: null,
      externalId,
      txid: spendTxid,
      pairingStatus: "pending" as const,
      pairedEventId: null,
    };

    const seeded = await seedEveryStore(
      versionFive,
      "version_five",
      [
        "events",
        "deposits",
        "sources",
        "strike-keys",
        "addresses",
        "utxos",
        "transfer-groups",
      ],
      { utxos: [spentRow, changeRow] },
    );

    await versionFive.table("events").put(outflow);
    versionFive.close();

    await db.open();

    expect(db.verno).toBe(13);
    await expectEveryStoreSurvived(seeded);
    expect(await db.events.get(outflow.id)).toEqual({
      ...outflow,
      sats: 51_000,
    });
    expect(await db.events.count()).toBe(2);

    db.close();
    await db.open();

    expect(await db.events.get(outflow.id)).toEqual({
      ...outflow,
      sats: 51_000,
    });
  });

  it("C14 — upgrades a version-6 database, keeping a row of each of its seven stores and adding an empty deleted-events", async () => {
    db.close();
    await Dexie.delete(DATABASE_NAME);

    const versionSix = await openAtVersion(6);
    const seeded = await seedEveryStore(versionSix, "version_six", [
      "events",
      "deposits",
      "sources",
      "strike-keys",
      "addresses",
      "utxos",
      "transfer-groups",
    ]);

    expect(versionSix.verno).toBe(6);

    versionSix.close();

    await db.open();

    expect(db.verno).toBe(13);
    await expectEveryStoreSurvived(seeded);
    expect(await db["deleted-events"].toArray()).toEqual([]);
  });

  it("opens a version-7 database at version 13 with every stored row preserved and empty statements, prices and coverage stores", async () => {
    db.close();
    await Dexie.delete(DATABASE_NAME);

    const versionSeven = await openAtVersion(7);
    const seeded = await seedEveryStore(versionSeven, "version_seven", [
      "events",
      "deposits",
      "sources",
      "strike-keys",
      "addresses",
      "utxos",
      "transfer-groups",
      "deleted-events",
    ]);

    expect(versionSeven.verno).toBe(7);

    versionSeven.close();

    await db.open();

    expect(db.verno).toBe(13);
    await expectEveryStoreSurvived(seeded);
    expect(await db.statements.toArray()).toEqual([]);
    expect(await db.prices.toArray()).toEqual([]);
    expect(await db.coverage.toArray()).toEqual([]);
  });

  it("C17 — upgrades a version-8 database, keeping every store and declaring empty prices and coverage stores", async () => {
    db.close();
    await Dexie.delete(DATABASE_NAME);

    const versionEight = await openAtVersion(8);
    const seeded = await seedEveryStore(versionEight, "version_eight", [
      "events",
      "deposits",
      "sources",
      "strike-keys",
      "addresses",
      "utxos",
      "transfer-groups",
      "deleted-events",
      "statements",
    ]);

    expect(versionEight.verno).toBe(8);

    versionEight.close();

    await db.open();

    expect(db.verno).toBe(13);
    await expectEveryStoreSurvived(seeded);
    expect(await db.prices.toArray()).toEqual([]);
    expect(await db.coverage.toArray()).toEqual([]);
  });

  it("upgrades a version-9 database, keeping every store and declaring an empty coverage store", async () => {
    db.close();
    await Dexie.delete(DATABASE_NAME);

    const versionNine = await openAtVersion(9);
    const seeded = await seedEveryStore(versionNine, "version_nine", [
      "events",
      "deposits",
      "sources",
      "strike-keys",
      "addresses",
      "utxos",
      "transfer-groups",
      "deleted-events",
      "statements",
      "prices",
    ]);

    expect(versionNine.verno).toBe(9);

    versionNine.close();

    await db.open();

    expect(db.verno).toBe(13);
    await expectEveryStoreSurvived(seeded);
    expect(await db.coverage.toArray()).toEqual([]);
  });

  it("C28 — upgrades a version-10 database, keeping every stored row and declaring an empty reconciliations store", async () => {
    db.close();
    await Dexie.delete(DATABASE_NAME);

    const versionTen = await openAtVersion(10);
    const seeded = await seedEveryStore(versionTen, "version_ten", [
      "events",
      "deposits",
      "sources",
      "strike-keys",
      "addresses",
      "utxos",
      "transfer-groups",
      "deleted-events",
      "statements",
      "prices",
      "coverage",
    ]);

    expect(versionTen.verno).toBe(10);

    versionTen.close();

    await db.open();

    expect(db.verno).toBe(13);
    await expectEveryStoreSurvived(seeded);
    expect(await db.reconciliations.toArray()).toEqual([]);
  });

  it("C5 — upgrades a version-11 database, keeping every stored row unchanged and declaring an empty fx-series store", async () => {
    db.close();
    await Dexie.delete(DATABASE_NAME);

    const versionEleven = await openAtVersion(11);
    const seeded = await seedEveryStore(versionEleven, "version_eleven", [
      "events",
      "deposits",
      "sources",
      "strike-keys",
      "addresses",
      "utxos",
      "transfer-groups",
      "deleted-events",
      "statements",
      "prices",
      "coverage",
      "reconciliations",
    ]);

    expect(versionEleven.verno).toBe(11);

    versionEleven.close();

    await db.open();

    expect(db.verno).toBe(13);
    await expectEveryStoreSurvived(seeded);
    expect(await db.table("fx-series").toArray()).toEqual([]);
  });

  it("upgrades a version-12 database, keeping every stored row unchanged and declaring the source index on events", async () => {
    db.close();
    await Dexie.delete(DATABASE_NAME);

    const versionTwelve = await openAtVersion(12);
    const seeded = await seedEveryStore(versionTwelve, "version_twelve", [
      "events",
      "deposits",
      "sources",
      "strike-keys",
      "addresses",
      "utxos",
      "transfer-groups",
      "deleted-events",
      "statements",
      "prices",
      "coverage",
      "reconciliations",
      "fx-series",
    ]);

    expect(versionTwelve.verno).toBe(12);

    versionTwelve.close();

    await db.open();

    expect(db.verno).toBe(13);
    await expectEveryStoreSurvived(seeded);
    const indexes = db.events.schema.indexes.map((index) => index.name).sort();

    expect(indexes).toEqual(
      [
        "[sourceId+occurredAt+id]",
        "[occurredAt+id]",
        "[type+occurredAt+id]",
        "txid",
      ].sort(),
    );
  });
});

describe("database selection", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.resetModules();
  });

  it("opens the real database name when mocking is disabled", async () => {
    vi.stubEnv("NEXT_PUBLIC_API_MOCKING", "disabled");
    vi.resetModules();

    const selected = await import("./client");

    expect(selected.db.name).toBe(DATABASE_NAME);
    expect(DATABASE_NAME).toBe("zk-sats");
    selected.db.close();
  });

  it("opens the demo database name when mocking is enabled", async () => {
    vi.stubEnv("NEXT_PUBLIC_API_MOCKING", "enabled");
    vi.resetModules();

    const selected = await import("./client");

    expect(selected.db.name).toBe(DEMO_DATABASE_NAME);
    expect(DEMO_DATABASE_NAME).not.toBe(DATABASE_NAME);
    selected.db.close();
  });
});
