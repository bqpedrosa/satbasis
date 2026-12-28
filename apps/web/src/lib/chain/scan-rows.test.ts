import {
  type Address,
  type ChainStateUtxo,
  makeAddressId,
  makeUtxoId,
} from "@satbasis/core";
import { describe, expect, it } from "vitest";
import type { ChainHistoryTransaction } from "@/lib/chain";
import {
  applyFees,
  applySpends,
  emptyHistory,
  foldHistoryPage,
  historyOutpoints,
  makeHistoryRows,
  outpointKey,
} from "./scan-rows";

const WALLET_ID = "wallet_rows";
const ADDRESS = "bc1qcr8te4kr609gcawutmrza0j4xv80jy8z306fyu";
const OTHER_ADDRESS = "bc1q27yd7vz8m5kz230wuyncfe3pyazez6ah58yzy0";
const OUTSIDE_ADDRESS = "bc1qw508d6qejxtdg4y5r3zarvary0c5xw7kv8f3t4";

const TXID_A = "a".repeat(64);
const TXID_B = "b".repeat(64);

const addressRow = (chain: 0 | 1, index: number, address: string): Address => ({
  id: makeAddressId({ walletId: WALLET_ID, chain, index }),
  walletId: WALLET_ID,
  chain,
  index,
  address,
  derivationPath: `m/84'/0'/0'/${chain}/${index}`,
  used: true,
});

const ADDRESSES = [addressRow(0, 0, ADDRESS), addressRow(1, 0, OTHER_ADDRESS)];

const transaction = (
  overrides: Partial<ChainHistoryTransaction> = {},
): ChainHistoryTransaction => ({
  txid: TXID_A,
  blockHeight: 800_000,
  blockTime: 1_700_000_000_000,
  vin: [{ txid: TXID_B, vout: 0 }],
  vout: [{ n: 0, valueSats: 120_000, address: ADDRESS }],
  ...overrides,
});

const storedRow = (
  overrides: Partial<ChainStateUtxo> = {},
): ChainStateUtxo => ({
  id: makeUtxoId({ walletId: WALLET_ID, txid: TXID_A, vout: 0 }),
  walletId: WALLET_ID,
  addressId: makeAddressId({ walletId: WALLET_ID, chain: 0, index: 0 }),
  txid: TXID_A,
  vout: 0,
  valueSats: 120_000,
  blockHeight: 800_000,
  blockTime: 1_700_000_000_000,
  linkedEventId: null,
  spentByTxid: null,
  spentBlockHeight: null,
  spentBlockTime: null,
  spentFeeSats: null,
  ...overrides,
});

describe("the history fold", () => {
  it("C1, C13 — keys every output by its outpoint with the page's block fields", () => {
    const history = foldHistoryPage(emptyHistory(), [
      transaction({
        vout: [
          { n: 0, valueSats: 120_000, address: ADDRESS },
          { n: 1, valueSats: 4_000, address: null },
        ],
      }),
    ]);

    expect([...history.outputs.values()]).toEqual([
      {
        txid: TXID_A,
        vout: 0,
        valueSats: 120_000,
        address: ADDRESS,
        blockHeight: 800_000,
        blockTime: 1_700_000_000_000,
      },
      {
        txid: TXID_A,
        vout: 1,
        valueSats: 4_000,
        address: null,
        blockHeight: 800_000,
        blockTime: 1_700_000_000_000,
      },
    ]);
  });

  it("C12 — records a spend from every input that names an outpoint", () => {
    const history = foldHistoryPage(emptyHistory(), [
      transaction({
        txid: TXID_B,
        vin: [
          { txid: TXID_A, vout: 0 },
          { txid: TXID_A, vout: 1 },
        ],
      }),
    ]);

    expect([...history.spends.entries()]).toEqual([
      [
        outpointKey({ txid: TXID_A, vout: 0 }),
        {
          spentByTxid: TXID_B,
          blockHeight: 800_000,
          blockTime: 1_700_000_000_000,
        },
      ],
      [
        outpointKey({ txid: TXID_A, vout: 1 }),
        {
          spentByTxid: TXID_B,
          blockHeight: 800_000,
          blockTime: 1_700_000_000_000,
        },
      ],
    ]);
    expect(historyOutpoints(history)).toEqual(new Set([`${TXID_B}:0`]));
  });

  it("C28 — records no spend from a coinbase input", () => {
    const history = foldHistoryPage(emptyHistory(), [
      transaction({ vin: [{ txid: null, vout: null }] }),
    ]);

    expect([...history.spends.entries()]).toEqual([]);
    expect(history.outputs.size).toBe(1);
  });
});

describe("the rows a history page writes", () => {
  it("C11 — writes a row for an output paying a derived address, spent or not", () => {
    const history = foldHistoryPage(emptyHistory(), [
      transaction({
        txid: TXID_B,
        vin: [{ txid: TXID_A, vout: 0 }],
        vout: [{ n: 0, valueSats: 120_000, address: ADDRESS }],
      }),
      transaction({ vin: [{ txid: "f0".repeat(32), vout: 0 }] }),
    ]);

    expect(makeHistoryRows(WALLET_ID, ADDRESSES, history)).toEqual([
      storedRow({
        spentByTxid: TXID_B,
        spentBlockHeight: 800_000,
        spentBlockTime: 1_700_000_000_000,
      }),
      storedRow({
        id: makeUtxoId({ walletId: WALLET_ID, txid: TXID_B, vout: 0 }),
        txid: TXID_B,
      }),
    ]);
  });

  it("C11 — writes nothing for an output paying an address outside this scan", () => {
    const history = foldHistoryPage(emptyHistory(), [
      transaction({
        vout: [
          { n: 0, valueSats: 50_000, address: OUTSIDE_ADDRESS },
          { n: 1, valueSats: 50_000, address: null },
        ],
      }),
    ]);

    expect(makeHistoryRows(WALLET_ID, ADDRESSES, history)).toEqual([]);
  });

  it("C11 — keeps each output on the chain and index of the address it pays", () => {
    const history = foldHistoryPage(emptyHistory(), [
      transaction({
        vout: [
          { n: 0, valueSats: 120_000, address: OTHER_ADDRESS },
          { n: 1, valueSats: 1_000, address: ADDRESS },
        ],
      }),
    ]);

    expect(
      makeHistoryRows(WALLET_ID, ADDRESSES, history).map(
        (row) => row.addressId,
      ),
    ).toEqual([
      makeAddressId({ walletId: WALLET_ID, chain: 0, index: 0 }),
      makeAddressId({ walletId: WALLET_ID, chain: 1, index: 0 }),
    ]);
  });
});

describe("the spends and fees a scan merges over its rows", () => {
  it("C12 — writes the spending transaction's block fields on the row it spent", () => {
    const [row] = applySpends(
      [storedRow()],
      [
        {
          txid: TXID_A,
          vout: 0,
          spentByTxid: TXID_B,
          blockHeight: 800_010,
          blockTime: 1_700_000_060_000,
        },
      ],
    );

    expect(row).toMatchObject({
      spentByTxid: TXID_B,
      spentBlockHeight: 800_010,
      spentBlockTime: 1_700_000_060_000,
      spentFeeSats: null,
    });
  });

  it("C12 — fills a fee only where the row carries none", () => {
    const recorded = storedRow({
      spentByTxid: TXID_B,
      spentFeeSats: 1_000,
    });
    const unrecorded = storedRow({
      id: makeUtxoId({ walletId: WALLET_ID, txid: TXID_B, vout: 1 }),
      txid: TXID_B,
      vout: 1,
      spentByTxid: TXID_B,
    });
    const rows = applyFees([recorded, unrecorded], new Map([[TXID_B, 2_000]]));

    expect(rows.map((row) => row.spentFeeSats)).toEqual([1_000, 2_000]);
  });

  it("C12 — writes no fee on an unspent row", () => {
    const [row] = applyFees([storedRow()], new Map([[TXID_B, 1_000]]));

    expect(row?.spentFeeSats).toBeNull();
  });
});
