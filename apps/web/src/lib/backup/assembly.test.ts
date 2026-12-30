import {
  type Address,
  type ChainStateUtxo,
  makeAddressId,
  makeUtxoId,
} from "@satbasis/core";
import { beforeEach, describe, expect, it } from "vitest";
import {
  clear,
  clearChainState,
  clearSources,
  clearStatements,
  clearStrikeKeys,
  listDeposits,
  listEvents,
  recordAddresses,
  recordUtxos,
  saveStatements,
  upsertDeposits,
  upsertEvents,
} from "@/lib/db";
import { DATABASE_NAME, DEMO_DATABASE_NAME, db } from "@/lib/db/client";
import {
  makeBackupDeps,
  makeDeposit,
  makeLedgerEvents,
  makeSource,
  makeStatementRecord,
  makeTransferGroup,
} from "../../test/backup-fixtures";
import {
  closeDemoStores,
  openDemoGraph,
  openRawDatabase,
  seedDemoAndRealStores,
} from "../../test/demo-store";
import { readBackupPayload } from "./assembly";

const CHAIN_UTXO_TXID = "c0ffee00c0ffee00c0ffee00c0ffee00";

const makeAddress = (): Address => ({
  id: makeAddressId({ walletId: "src_wallet", chain: 0, index: 0 }),
  walletId: "src_wallet",
  chain: 0,
  index: 0,
  address: "bc1qchainstateaddress",
  derivationPath: "m/84'/0'/0'/0/0",
  used: true,
});

const makeUtxo = (): ChainStateUtxo => ({
  id: makeUtxoId({ walletId: "src_wallet", txid: CHAIN_UTXO_TXID, vout: 0 }),
  walletId: "src_wallet",
  addressId: makeAddressId({ walletId: "src_wallet", chain: 0, index: 0 }),
  txid: CHAIN_UTXO_TXID,
  vout: 0,
  valueSats: 50_000,
  blockHeight: 800_000,
  blockTime: 1_700_000_000_000,
  linkedEventId: null,
  spentByTxid: null,
  spentBlockHeight: null,
  spentBlockTime: null,
  spentFeeSats: null,
});

beforeEach(async () => {
  await clear();
  await clearSources();
  await clearStrikeKeys();
  await clearChainState();
  await clearStatements();
  await db.deposits.clear();
});

describe("readBackupPayload over the repositories", () => {
  it("carries the stored events and deposits", async () => {
    await upsertEvents(makeLedgerEvents());
    await upsertDeposits([makeDeposit()]);

    const payload = await readBackupPayload();

    const byId = (left: { id: string }, right: { id: string }): number =>
      left.id.localeCompare(right.id);

    expect([...payload.events].sort(byId)).toEqual(
      [...makeLedgerEvents()].sort(byId),
    );
    expect(payload.deposits).toEqual([makeDeposit()]);
  });

  it("C11 — carries every stored tombstone's provenance", async () => {
    const tombstones = [
      {
        id: "evt_gone",
        deletedAt: 1_700_000_400_000,
        occurredAt: 1_699_000_000_000,
        type: "acquisition" as const,
        sats: 150_000,
        sourceLabel: "Strike",
        description: "Weekly buy",
      },
      {
        id: "evt_gone_legacy",
        deletedAt: 1_700_000_450_000,
      },
      {
        id: "evt_gone_later",
        deletedAt: 1_700_000_500_000,
        occurredAt: 1_699_000_100_000,
        type: "disposal" as const,
        sats: 0,
        sourceLabel: null,
        description: null,
      },
    ];

    await db["deleted-events"].bulkPut(tombstones);

    const payload = await readBackupPayload();

    expect(payload.deletedEvents).toEqual([
      tombstones[0],
      tombstones[2],
      tombstones[1],
    ]);
  });

  it("C12 — carries every stored statement record", async () => {
    const record = makeStatementRecord();

    await saveStatements([record]);

    const payload = await readBackupPayload();

    expect(payload.statements).toEqual([record]);
  });

  it("does not mutate the stores while reading", async () => {
    await upsertEvents(makeLedgerEvents());
    await upsertDeposits([makeDeposit()]);
    const beforeEvents = await listEvents();
    const beforeDeposits = await listDeposits();

    await readBackupPayload();

    expect(await listEvents()).toEqual(beforeEvents);
    expect(await listDeposits()).toEqual(beforeDeposits);
  });
});

describe("readBackupPayload source membership", () => {
  it("carries the wallet descriptor and withholds it from other sources", async () => {
    const wallet = makeSource({ id: "src_wallet", kind: "wallet" });
    const strike = makeSource({
      id: "src_strike",
      kind: "strike",
      label: "Strike",
    });
    const deps = makeBackupDeps();
    const payload = await readBackupPayload({
      ...deps,
      sources: {
        ...deps.sources,
        listSources: async () => [wallet, strike],
        listWalletDescriptors: async () => [
          { sourceId: "src_wallet", descriptor: "zpub-live", createdAt: 1 },
        ],
      },
    });

    expect(payload.sources[0]).toEqual({
      ...wallet,
      descriptor: "zpub-live",
      scriptType: "p2wpkh",
    });
    expect(payload.sources[1]).toEqual(strike);
    expect(Object.hasOwn(payload.sources[1] as object, "descriptor")).toBe(
      false,
    );
  });

  it("carries a wallet's declared script type beside its descriptor", async () => {
    const wallet = makeSource({ id: "src_wallet", kind: "wallet" });
    const deps = makeBackupDeps();
    const payload = await readBackupPayload({
      ...deps,
      sources: {
        ...deps.sources,
        listSources: async () => [wallet],
        listWalletDescriptors: async () => [
          {
            sourceId: "src_wallet",
            descriptor: "xpub-legacy",
            createdAt: 1,
            scriptType: "p2pkh",
          },
        ],
      },
    });

    expect(payload.sources[0]).toEqual({
      ...wallet,
      descriptor: "xpub-legacy",
      scriptType: "p2pkh",
    });
  });

  it("carries a taproot wallet's p2tr beside its descriptor", async () => {
    const wallet = makeSource({ id: "src_wallet", kind: "wallet" });
    const deps = makeBackupDeps();
    const payload = await readBackupPayload({
      ...deps,
      sources: {
        ...deps.sources,
        listSources: async () => [wallet],
        listWalletDescriptors: async () => [
          {
            sourceId: "src_wallet",
            descriptor: "xpub-taproot",
            createdAt: 1,
            scriptType: "p2tr",
          },
        ],
      },
    });

    expect(payload.sources[0]).toEqual({
      ...wallet,
      descriptor: "xpub-taproot",
      scriptType: "p2tr",
    });
  });

  it("carries a key only for the sources that opted in", async () => {
    const optedIn = makeSource({
      id: "src_in",
      kind: "strike",
      label: "In",
    });
    const optedOut = makeSource({
      id: "src_out",
      kind: "strike",
      label: "Out",
    });
    const deps = makeBackupDeps();
    const payload = await readBackupPayload({
      ...deps,
      sources: {
        ...deps.sources,
        listSources: async () => [optedIn, optedOut],
      },
      strikeKeys: {
        ...deps.strikeKeys,
        listStrikeKeySourceIds: async () => ["src_in"],
        readStrikeKey: async (sourceId) =>
          sourceId === "src_in" ? "strike-key" : null,
      },
    });

    expect(payload.strikeKeys).toEqual([
      { sourceId: "src_in", key: "strike-key" },
    ]);
  });

  it("resolves key presence from the key record, not the kind", async () => {
    const keyedAccount = makeSource({
      id: "src_keyed",
      kind: "strike",
      label: "Strike",
    });
    const keylessAccount = makeSource({
      id: "src_keyless",
      kind: "strike",
      label: "Strike without a key",
    });
    const keylessWallet = makeSource({
      id: "src_wallet",
      kind: "wallet",
      label: "Ledger",
    });
    const deps = makeBackupDeps();
    const payload = await readBackupPayload({
      ...deps,
      sources: {
        ...deps.sources,
        listSources: async () => [keyedAccount, keylessAccount, keylessWallet],
      },
      strikeKeys: {
        ...deps.strikeKeys,
        listStrikeKeySourceIds: async () => ["src_keyed", "src_wallet"],
        readStrikeKey: async (sourceId) => `key-${sourceId}`,
      },
    });

    expect(payload.strikeKeys).toEqual([
      { sourceId: "src_keyed", key: "key-src_keyed" },
      { sourceId: "src_wallet", key: "key-src_wallet" },
    ]);
  });

  it("carries no key at all when no source opted in", async () => {
    const deps = makeBackupDeps();
    const payload = await readBackupPayload({
      ...deps,
      sources: {
        ...deps.sources,
        listSources: async () => [
          makeSource({ id: "src_out", kind: "strike" }),
        ],
      },
    });

    expect(payload.strikeKeys).toEqual([]);
  });

  it("carries the preferences as stored", async () => {
    const deps = makeBackupDeps({
      getPreferences: () => ({
        currency: "EUR",
        lastBackupAt: 1_600_000_000_000,
      }),
    });

    const payload = await readBackupPayload(deps);

    expect(payload.preferences).toEqual({
      currency: "EUR",
      lastBackupAt: 1_600_000_000_000,
    });
  });

  it("carries no trace of the device storage request", async () => {
    const payload = await readBackupPayload();

    expect(Object.keys(payload.preferences).sort()).toEqual([
      "currency",
      "lastBackupAt",
    ]);
    expect(JSON.stringify(payload)).not.toContain(
      "zk-sats.storage-persist-asked",
    );
  });
});

describe("readBackupPayload with the demo store open", () => {
  it("reads demo rows only from the open demo store", async () => {
    await openDemoGraph();
    const client = await import("../db/client");
    const demo = await openRawDatabase(DEMO_DATABASE_NAME);
    const raw = await openRawDatabase(DATABASE_NAME);

    try {
      expect(client.db.name).toBe(DEMO_DATABASE_NAME);

      const { readBackupPayload: readDemoPayload } = await import("./assembly");

      const demoEvents = makeLedgerEvents();
      const realEvent = {
        ...demoEvents[0],
        id: "evt_realonly",
        sourceId: "src_realonly_strike",
        sourceLabel: "Real only",
        externalId: "realonly-purchase",
      };
      const seeded = await seedDemoAndRealStores(
        demo,
        raw,
        {
          events: demoEvents,
          deposit: makeDeposit({ transactionId: "txn_demoonly" }),
          wallet: makeSource({
            id: "src_demo_wallet",
            kind: "wallet",
            label: "Demo wallet",
          }),
          strike: makeSource({
            id: "src_demo_strike",
            kind: "strike",
            label: "Demo Strike",
          }),
          descriptor: "zpub-demoonly",
          group: makeTransferGroup({ id: "grp_demoonly" }),
          deletedEvents: [
            { id: "evt_demoonly_gone", deletedAt: 1_700_000_400_000 },
          ],
          statement: makeStatementRecord({
            sourceId: "src_demo_strike",
            fileName: "demoonly.csv",
          }),
          strikeKey: "demoonly-key",
        },
        {
          events: [realEvent],
          deposit: makeDeposit({ transactionId: "txn_realonly" }),
          wallet: makeSource({
            id: "src_realonly_wallet",
            kind: "wallet",
            label: "Real only wallet",
          }),
          strike: makeSource({
            id: "src_realonly_strike",
            kind: "strike",
            label: "Real only Strike",
          }),
          descriptor: "zpub-realonly",
          group: makeTransferGroup({
            id: "grp_realonly",
            outflowEventIds: ["evt_realonly"],
            inflowEventIds: ["evt_realonly_in"],
          }),
          deletedEvents: [
            { id: "evt_realonly_gone", deletedAt: 1_700_000_500_000 },
          ],
          statement: makeStatementRecord({
            sourceId: "src_realonly_strike",
            fileName: "realonly.csv",
          }),
          strikeKey: "realonly-key",
        },
      );
      const demoDeposit = seeded.demo.deposit;
      const demoWallet = seeded.demo.wallet;
      const demoStrike = seeded.demo.strike;
      const demoGroup = seeded.demo.group;
      const demoDeleted = seeded.demo.deletedEvents;
      const demoStatement = seeded.demo.statement;

      const payload = await readDemoPayload();
      const byId = (left: { id: string }, right: { id: string }): number =>
        left.id.localeCompare(right.id);

      expect([...payload.events].sort(byId)).toEqual(
        [...demoEvents].sort(byId),
      );
      expect(payload.deposits).toEqual([demoDeposit]);
      expect(payload.sources.map((source) => source.id).sort()).toEqual([
        "src_demo_strike",
        "src_demo_wallet",
      ]);
      expect(
        payload.sources.find((source) => source.id === "src_demo_wallet"),
      ).toEqual({
        ...demoWallet,
        descriptor: "zpub-demoonly",
        scriptType: "p2wpkh",
      });
      expect(
        payload.sources.find((source) => source.id === "src_demo_strike"),
      ).toEqual(demoStrike);
      expect(payload.groups).toEqual([demoGroup]);
      expect(payload.deletedEvents).toEqual(demoDeleted);
      expect(payload.statements).toEqual([demoStatement]);
      expect(payload.strikeKeys).toEqual([
        { sourceId: "src_demo_strike", key: "demoonly-key" },
      ]);
      expect(JSON.stringify(payload)).not.toContain("realonly");
    } finally {
      await closeDemoStores([demo, raw]);
    }
  });
});

describe("readBackupPayload chain-state exclusion", () => {
  it("carries exactly eight members and no stored address or outpoint", async () => {
    const address = makeAddress();
    const utxo = makeUtxo();

    await recordAddresses([address]);
    await recordUtxos([utxo]);
    expect(await db.addresses.count()).toBe(1);
    expect(await db.utxos.count()).toBe(1);

    const payload = await readBackupPayload();
    const serialised = JSON.stringify(payload);

    expect(Object.keys(payload).sort()).toEqual([
      "deletedEvents",
      "deposits",
      "events",
      "groups",
      "preferences",
      "sources",
      "statements",
      "strikeKeys",
    ]);
    expect(serialised).not.toContain(address.address);
    expect(serialised).not.toContain(CHAIN_UTXO_TXID);
  });
});
