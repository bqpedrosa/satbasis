import {
  type Address,
  type ChainStateUtxo,
  makeAddressId,
  makeUtxoId,
} from "@zk-sats/core";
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
import { db } from "@/lib/db/client";
import {
  makeBackupDeps,
  makeDeposit,
  makeLedgerEvents,
  makeSource,
  makeStatementRecord,
} from "../../test/backup-fixtures";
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

  it("C11 — carries every stored tombstone", async () => {
    await db["deleted-events"].bulkPut([
      { id: "evt_gone", deletedAt: 1_700_000_400_000 },
      { id: "evt_gone_later", deletedAt: 1_700_000_500_000 },
    ]);

    const payload = await readBackupPayload();

    expect(payload.deletedEvents).toEqual([
      { id: "evt_gone", deletedAt: 1_700_000_400_000 },
      { id: "evt_gone_later", deletedAt: 1_700_000_500_000 },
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

    expect(payload.sources[0]).toEqual({ ...wallet, descriptor: "zpub-live" });
    expect(payload.sources[1]).toEqual(strike);
    expect(Object.hasOwn(payload.sources[1] as object, "descriptor")).toBe(
      false,
    );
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
