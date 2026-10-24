import { render, screen, waitFor } from "@testing-library/react";
import {
  type Address,
  type ChainStateUtxo,
  makeAddressId,
  makeUtxoId,
} from "@zk-sats/core";
import { makeDemoLedgerEvents, makeDemoSources } from "@zk-sats/core/fixtures";
import { beforeEach, describe, expect, it } from "vitest";
import {
  clearLocalData,
  hasAskedForPersistence,
  noteStorageWrite,
} from "@/lib";
import {
  clearChainState,
  ledgerRepository,
  listAddresses,
  listUtxos,
  recordAddresses,
  recordUtxos,
  sourceRepository,
} from "@/lib/db";
import { db } from "@/lib/db/client";
import { LocalStoreProvider } from "./local-store-provider";

const WALLET_ID = "src_wallet";

const makeAddress = (): Address => ({
  id: makeAddressId({ walletId: WALLET_ID, chain: 0, index: 0 }),
  walletId: WALLET_ID,
  chain: 0,
  index: 0,
  address: "bc1qaddress0",
  derivationPath: "m/84'/0'/0'/0/0",
  used: true,
});

const makeUtxo = (): ChainStateUtxo => ({
  id: makeUtxoId({ walletId: WALLET_ID, txid: "tx1", vout: 0 }),
  walletId: WALLET_ID,
  addressId: makeAddressId({ walletId: WALLET_ID, chain: 0, index: 0 }),
  txid: "tx1",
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
  window.localStorage.clear();
  await ledgerRepository.clear();
  await sourceRepository.clear();
  await clearChainState();
});

describe("LocalStoreProvider", () => {
  it("seeds the demo fixtures before rendering children", async () => {
    render(
      <LocalStoreProvider demo>
        <p>ready</p>
      </LocalStoreProvider>,
    );

    expect(screen.queryByText("ready")).not.toBeInTheDocument();
    expect(await screen.findByText("ready")).toBeInTheDocument();
    expect(await ledgerRepository.listEvents()).toHaveLength(30);
    expect(await sourceRepository.listSources()).toHaveLength(3);
  });

  it("renders children immediately outside demo mode without seeding", async () => {
    render(
      <LocalStoreProvider demo={false}>
        <p>ready</p>
      </LocalStoreProvider>,
    );

    expect(screen.getByText("ready")).toBeInTheDocument();
    expect(await ledgerRepository.listEvents()).toEqual([]);
    expect(await sourceRepository.listSources()).toEqual([]);
  });

  it("does not ask the browser to keep storage while seeding the demo", async () => {
    render(
      <LocalStoreProvider demo>
        <p>ready</p>
      </LocalStoreProvider>,
    );

    await screen.findByText("ready");

    expect(hasAskedForPersistence()).toBe(false);
  });

  it("clears the persistence request on delete-all so the next write asks", async () => {
    render(
      <LocalStoreProvider demo={false}>
        <p>ready</p>
      </LocalStoreProvider>,
    );

    await noteStorageWrite();
    expect(hasAskedForPersistence()).toBe(true);

    await clearLocalData();

    expect(hasAskedForPersistence()).toBe(false);
  });

  it("clears every local store when local data is deleted", async () => {
    await ledgerRepository.upsertEvents(makeDemoLedgerEvents());
    await sourceRepository.upsertSources(makeDemoSources());
    await recordAddresses([makeAddress()]);
    await recordUtxos([makeUtxo()]);

    render(
      <LocalStoreProvider demo={false}>
        <p>ready</p>
      </LocalStoreProvider>,
    );

    await waitFor(() => {
      expect(screen.getByText("ready")).toBeInTheDocument();
    });

    expect(await listAddresses(WALLET_ID)).toHaveLength(1);
    expect(await listUtxos(WALLET_ID)).toHaveLength(1);

    await clearLocalData();

    expect(await ledgerRepository.listEvents()).toEqual([]);
    expect(await sourceRepository.listSources()).toEqual([]);
    expect(await listAddresses(WALLET_ID)).toEqual([]);
    expect(await listUtxos(WALLET_ID)).toEqual([]);
  });

  it("keeps the chain state cleared after a reload", async () => {
    await recordAddresses([makeAddress()]);
    await recordUtxos([makeUtxo()]);

    render(
      <LocalStoreProvider demo={false}>
        <p>ready</p>
      </LocalStoreProvider>,
    );

    await waitFor(() => {
      expect(screen.getByText("ready")).toBeInTheDocument();
    });

    expect(await listAddresses(WALLET_ID)).toHaveLength(1);

    await clearLocalData();
    db.close();
    await db.open();

    expect(await listAddresses(WALLET_ID)).toEqual([]);
    expect(await listUtxos(WALLET_ID)).toEqual([]);
  });
});
