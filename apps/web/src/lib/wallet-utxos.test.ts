import {
  type Address,
  type ChainStateUtxo,
  makeAddressId,
  makeUtxoId,
} from "@satbasis/core";
import { describe, expect, it } from "vitest";
import { deriveWalletUtxos } from "./wallet-utxos";

const addressRow = (
  walletId: string,
  chain: 0 | 1,
  index: number,
): Address => ({
  id: makeAddressId({ walletId, chain, index }),
  walletId,
  chain,
  index,
  address: `bc1q${walletId}${chain}${index}`,
  derivationPath: `m/84'/0'/0'/${chain}/${index}`,
  used: true,
});

const utxoRow = (
  txid: string,
  overrides: Partial<ChainStateUtxo> = {},
): ChainStateUtxo => ({
  id: makeUtxoId({ walletId: "wallet_a", txid, vout: overrides.vout ?? 0 }),
  walletId: "wallet_a",
  addressId: makeAddressId({ walletId: "wallet_a", chain: 0, index: 0 }),
  txid,
  vout: 0,
  valueSats: 10_000,
  blockHeight: 800_000,
  blockTime: 1_700_000_000_000,
  linkedEventId: null,
  spentByTxid: null,
  spentBlockHeight: null,
  spentBlockTime: null,
  spentFeeSats: null,
  ...overrides,
});

const ADDRESSES = [
  addressRow("wallet_a", 0, 0),
  addressRow("wallet_a", 0, 2),
  addressRow("wallet_a", 1, 0),
];

describe("deriveWalletUtxos", () => {
  it("lists only unspent UTXOs joined to stored addresses, unconfirmed first then newest", () => {
    const rows = deriveWalletUtxos(ADDRESSES, [
      utxoRow("tx_old", { valueSats: 20_000, blockTime: 1_600_000_000_000 }),
      utxoRow("tx_confirmed_spent", {
        valueSats: 70_000,
        spentByTxid: "tx_spend_confirmed",
        spentBlockHeight: 800_001,
        spentBlockTime: 1_700_000_100_000,
      }),
      utxoRow("tx_mempool_spent", {
        valueSats: 30_000,
        spentByTxid: "tx_spend_mempool",
      }),
      utxoRow("tx_deleted_receipt", {
        valueSats: 50_000,
        blockHeight: null,
        blockTime: null,
        linkedEventId: "evt_deleted_receipt",
      }),
      utxoRow("tx_new", { valueSats: 25_000, blockTime: 1_800_000_000_000 }),
    ]);

    expect(rows.map((row) => row.txid)).toEqual([
      "tx_deleted_receipt",
      "tx_new",
      "tx_old",
    ]);
    expect(rows.reduce((total, row) => total + row.valueSats, 0)).toBe(95_000);
  });

  it("breaks ties by txid then vout, with unconfirmed rows ordered among themselves the same way", () => {
    const rows = deriveWalletUtxos(ADDRESSES, [
      utxoRow("tx_b", { vout: 1, blockTime: 1_700_000_000_000 }),
      utxoRow("tx_a", { vout: 2, blockTime: 1_700_000_000_000 }),
      utxoRow("tx_a", { vout: 0, blockTime: 1_700_000_000_000 }),
      utxoRow("tx_d", { vout: 0, blockHeight: null, blockTime: null }),
      utxoRow("tx_c", { vout: 3, blockHeight: null, blockTime: null }),
      utxoRow("tx_c", { vout: 1, blockHeight: null, blockTime: null }),
    ]);

    expect(rows.map((row) => `${row.txid}:${row.vout}`)).toEqual([
      "tx_c:1",
      "tx_c:3",
      "tx_d:0",
      "tx_a:0",
      "tx_a:2",
      "tx_b:1",
    ]);
  });

  it("drops a row whose addressId joins to no stored address and carries only chain and index from the join", () => {
    const internalAddress = addressRow("wallet_a", 1, 0);
    const rows = deriveWalletUtxos(ADDRESSES, [
      utxoRow("tx_internal", {
        addressId: internalAddress.id,
        valueSats: 25_000,
      }),
      utxoRow("tx_unknown_address", {
        addressId: makeAddressId({ walletId: "wallet_a", chain: 0, index: 99 }),
      }),
    ]);

    expect(rows).toEqual([
      {
        txid: "tx_internal",
        vout: 0,
        valueSats: 25_000,
        blockTime: 1_700_000_000_000,
        chain: 1,
        index: 0,
      },
    ]);
    expect(JSON.stringify(rows)).not.toContain("bc1q");
    expect(JSON.stringify(rows)).not.toContain("m/84'");
  });

  it("keeps the same order on a second derivation over identical rows", () => {
    const utxos = [
      utxoRow("tx_b", { blockTime: 1_600_000_000_000 }),
      utxoRow("tx_a", { blockHeight: null, blockTime: null }),
    ];

    expect(deriveWalletUtxos(ADDRESSES, utxos)).toEqual(
      deriveWalletUtxos(ADDRESSES, [...utxos].reverse()),
    );
  });
});
