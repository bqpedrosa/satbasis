import "fake-indexeddb/auto";
import {
  type Address,
  type ChainStateUtxo,
  makeAddressId,
  makeUtxoId,
} from "@zk-sats/core";
import { afterEach, describe, expect, it } from "vitest";
import { clearChainState, recordAddresses, recordUtxos } from "./db";
import {
  readWalletSummaries,
  summariseWalletChainState,
} from "./wallet-summary";

const TXID = "a".repeat(64);

const addressRow = (
  walletId: string,
  chain: 0 | 1,
  index: number,
  used = false,
): Address => ({
  id: makeAddressId({ walletId, chain, index }),
  walletId,
  chain,
  index,
  address: `bc1q${walletId}${chain}${index}`,
  derivationPath: `${chain}/${index}`,
  used,
});

const rows = (
  walletId: string,
  chain: 0 | 1,
  count: number,
  usedAt: readonly number[] = [],
): Address[] =>
  Array.from({ length: count }, (_, index) =>
    addressRow(walletId, chain, index, usedAt.includes(index)),
  );

const utxoRow = (
  walletId: string,
  index: number,
  valueSats: number,
  vout = 0,
): ChainStateUtxo => ({
  id: makeUtxoId({ walletId, txid: TXID, vout }),
  walletId,
  addressId: makeAddressId({ walletId, chain: 0, index }),
  txid: TXID,
  vout,
  valueSats,
  blockHeight: null,
  blockTime: null,
  linkedEventId: null,
});

afterEach(async () => {
  await clearChainState();
});

describe("summariseWalletChainState", () => {
  it("reports the addresses, outputs and sats the wallet's chain state holds", () => {
    const addresses = [
      ...rows("wallet_a", 0, 20, [0]),
      ...rows("wallet_a", 1, 20),
    ];
    const utxos = [
      utxoRow("wallet_a", 0, 120_000, 0),
      utxoRow("wallet_a", 0, 15_000, 1),
    ];

    expect(summariseWalletChainState(addresses, utxos)).toEqual({
      addresses: 40,
      outputs: 2,
      sats: 135_000,
      offersDeeper: false,
      chains: {
        external: {
          addresses: 20,
          outputs: 2,
          sats: 135_000,
          walkedTo: 19,
          boundaryUsed: false,
        },
        internal: {
          addresses: 20,
          outputs: 0,
          sats: 0,
          walkedTo: 19,
          boundaryUsed: false,
        },
      },
    });
  });

  it("counts confirmed and unconfirmed outputs alike", () => {
    const addresses = rows("wallet_a", 0, 20, [0]);
    const utxos = [
      utxoRow("wallet_a", 0, 120_000, 0),
      {
        ...utxoRow("wallet_a", 0, 15_000, 1),
        blockHeight: null,
        blockTime: null,
      },
    ];

    const summary = summariseWalletChainState(addresses, utxos);

    expect(summary.outputs).toBe(2);
    expect(summary.sats).toBe(135_000);
  });

  it("describes the whole record, including rows an earlier wider walk stored", () => {
    const addresses = [
      ...rows("wallet_a", 0, 100, [0, 19]),
      ...rows("wallet_a", 1, 20),
    ];
    const utxos = [utxoRow("wallet_a", 0, 120_000)];

    expect(summariseWalletChainState(addresses, utxos)).toMatchObject({
      addresses: 120,
      outputs: 1,
      chains: { external: { addresses: 100, walkedTo: 99 } },
    });
  });

  it("keeps two wallets from the same descriptor apart", () => {
    const first = summariseWalletChainState(rows("wallet_a", 0, 20, [0]), [
      utxoRow("wallet_a", 0, 10_000),
    ]);
    const second = summariseWalletChainState(rows("wallet_b", 0, 20, [0]), [
      utxoRow("wallet_b", 0, 20_000),
      utxoRow("wallet_b", 0, 5_000, 1),
    ]);

    expect(first).toMatchObject({ addresses: 20, outputs: 1, sats: 10_000 });
    expect(second).toMatchObject({ addresses: 20, outputs: 2, sats: 25_000 });
  });

  it("reports zeros and no deeper offer for a wallet with no chain state", () => {
    expect(summariseWalletChainState([], [])).toEqual({
      addresses: 0,
      outputs: 0,
      sats: 0,
      offersDeeper: false,
      chains: {
        external: {
          addresses: 0,
          outputs: 0,
          sats: 0,
          walkedTo: null,
          boundaryUsed: false,
        },
        internal: {
          addresses: 0,
          outputs: 0,
          sats: 0,
          walkedTo: null,
          boundaryUsed: false,
        },
      },
    });
  });

  it("offers a deeper scan only when the last walk ended on a used address", () => {
    const complete = summariseWalletChainState(
      rows("wallet_a", 0, 20, [0]),
      [],
    );
    const idleTail = summariseWalletChainState(
      rows("wallet_a", 0, 20, [3]),
      [],
    );
    const boundaryUsed = summariseWalletChainState(
      rows("wallet_a", 0, 20, [19]),
      [],
    );
    const internalBoundary = summariseWalletChainState(
      rows("wallet_a", 1, 20, [19]),
      [],
    );

    expect(complete.offersDeeper).toBe(false);
    expect(idleTail.offersDeeper).toBe(false);
    expect(boundaryUsed.offersDeeper).toBe(true);
    expect(boundaryUsed.chains.external.boundaryUsed).toBe(true);
    expect(internalBoundary.offersDeeper).toBe(true);
  });

  it("does not offer a deeper scan for a completed walk that used its first address", () => {
    const summary = summariseWalletChainState(rows("wallet_a", 0, 20, [0]), []);

    expect(summary.chains.external.boundaryUsed).toBe(false);
    expect(summary.offersDeeper).toBe(false);
  });
});

describe("readWalletSummaries", () => {
  it("reads each wallet's own rows by id", async () => {
    await recordAddresses([
      ...rows("wallet_a", 0, 20, [0]),
      ...rows("wallet_b", 0, 20, [0]),
    ]);
    await recordUtxos([
      utxoRow("wallet_a", 0, 10_000),
      utxoRow("wallet_b", 0, 20_000),
      utxoRow("wallet_b", 0, 5_000, 1),
    ]);

    const summaries = await readWalletSummaries(["wallet_a", "wallet_b"]);

    expect(summaries.wallet_a).toMatchObject({ outputs: 1, sats: 10_000 });
    expect(summaries.wallet_b).toMatchObject({ outputs: 2, sats: 25_000 });
  });
});
