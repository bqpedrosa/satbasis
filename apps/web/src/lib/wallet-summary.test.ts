import "fake-indexeddb/auto";
import {
  type Address,
  type ChainStateUtxo,
  deriveAddress,
  makeAddressId,
  makeUtxoId,
} from "@satbasis/core";
import { DEMO_BIP86_XPUB_DESCRIPTOR } from "@satbasis/core/fixtures";
import { afterEach, describe, expect, it } from "vitest";
import { clearChainState, listUtxos, recordAddresses, recordUtxos } from "./db";
import {
  deriveWalletShortWalks,
  summariseWalletChainState,
} from "./wallet-summary";
import { readWalletSummaries } from "./wallet-summary-store";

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
  chain: 0 | 1 = 0,
  overrides: Partial<ChainStateUtxo> = {},
): ChainStateUtxo => ({
  id: makeUtxoId({ walletId, txid: TXID, vout }),
  walletId,
  addressId: makeAddressId({ walletId, chain, index }),
  txid: TXID,
  vout,
  valueSats,
  blockHeight: null,
  blockTime: null,
  linkedEventId: null,
  spentByTxid: null,
  spentBlockHeight: null,
  spentBlockTime: null,
  spentFeeSats: null,
  ...overrides,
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
      offersExtension: true,
      chains: {
        external: {
          addresses: 20,
          outputs: 2,
          sats: 135_000,
          walkedTo: 19,
          boundaryState: "limitReachedBoundaryUnused",
          gapProven: false,
          coveredAt: null,
        },
        internal: {
          addresses: 20,
          outputs: 0,
          sats: 0,
          walkedTo: 19,
          boundaryState: "complete",
          gapProven: true,
          coveredAt: null,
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

  it("counts only unspent stored outputs in the found totals", () => {
    const addresses = [
      ...rows("wallet_a", 0, 20, [0]),
      ...rows("wallet_a", 1, 20),
    ];
    const utxos = [
      utxoRow("wallet_a", 0, 100_000, 0, 0, {
        blockHeight: 800_000,
        blockTime: 1_700_000_000_000,
      }),
      utxoRow("wallet_a", 0, 20_000, 1, 0, {
        blockHeight: 800_000,
        blockTime: 1_700_000_000_000,
        spentByTxid: "b".repeat(64),
      }),
      utxoRow("wallet_a", 0, 30_000, 2, 0, {
        blockHeight: 800_000,
        blockTime: 1_700_000_000_000,
        spentByTxid: "c".repeat(64),
        spentBlockHeight: 800_001,
        spentBlockTime: 1_700_000_100_000,
        spentFeeSats: 1_000,
      }),
      utxoRow("wallet_a", 0, 5_000, 3, 0, {
        linkedEventId: "deleted-event-id",
      }),
      utxoRow("wallet_a", 0, 7_000, 0, 1, {
        blockHeight: 800_000,
        blockTime: 1_700_000_000_000,
      }),
      utxoRow("wallet_a", 0, 9_000, 1, 1, {
        blockHeight: 800_000,
        blockTime: 1_700_000_000_000,
        spentByTxid: "d".repeat(64),
        spentBlockHeight: 800_001,
        spentBlockTime: 1_700_000_100_000,
      }),
    ];

    const summary = summariseWalletChainState(addresses, utxos, [
      {
        id: "wallet_a:0",
        walletId: "wallet_a",
        chain: 0,
        coveredAt: 1_700_000_000_000,
      },
    ]);

    expect(summary).toEqual({
      addresses: 40,
      outputs: 3,
      sats: 112_000,
      offersExtension: true,
      chains: {
        external: {
          addresses: 20,
          outputs: 2,
          sats: 105_000,
          walkedTo: 19,
          boundaryState: "limitReachedBoundaryUnused",
          gapProven: false,
          coveredAt: 1_700_000_000_000,
        },
        internal: {
          addresses: 20,
          outputs: 1,
          sats: 7_000,
          walkedTo: 19,
          boundaryState: "complete",
          gapProven: true,
          coveredAt: null,
        },
      },
    });
  });

  it("reports zero outputs and sats when every stored output is spent", () => {
    const addresses = rows("wallet_a", 0, 20, [0]);
    const utxos = [
      utxoRow("wallet_a", 0, 120_000, 0, 0, {
        blockHeight: 800_000,
        blockTime: 1_700_000_000_000,
        spentByTxid: "b".repeat(64),
        spentBlockHeight: 800_001,
        spentBlockTime: 1_700_000_100_000,
        spentFeeSats: 1_000,
      }),
      utxoRow("wallet_a", 0, 15_000, 1, 0, {
        blockHeight: 800_000,
        blockTime: 1_700_000_000_000,
        spentByTxid: "c".repeat(64),
      }),
    ];

    expect(summariseWalletChainState(addresses, utxos)).toEqual({
      addresses: 20,
      outputs: 0,
      sats: 0,
      offersExtension: true,
      chains: {
        external: {
          addresses: 20,
          outputs: 0,
          sats: 0,
          walkedTo: 19,
          boundaryState: "limitReachedBoundaryUnused",
          gapProven: false,
          coveredAt: null,
        },
        internal: {
          addresses: 0,
          outputs: 0,
          sats: 0,
          walkedTo: null,
          boundaryState: "limitReachedBoundaryUnused",
          gapProven: false,
          coveredAt: null,
        },
      },
    });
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

  it("reports zeros and an extension for a wallet with no chain state", () => {
    expect(summariseWalletChainState([], [])).toEqual({
      addresses: 0,
      outputs: 0,
      sats: 0,
      offersExtension: true,
      chains: {
        external: {
          addresses: 0,
          outputs: 0,
          sats: 0,
          walkedTo: null,
          boundaryState: "limitReachedBoundaryUnused",
          gapProven: false,
          coveredAt: null,
        },
        internal: {
          addresses: 0,
          outputs: 0,
          sats: 0,
          walkedTo: null,
          boundaryState: "limitReachedBoundaryUnused",
          gapProven: false,
          coveredAt: null,
        },
      },
    });
  });

  it("offers a deeper scan for every chain that stopped before proving its gap", () => {
    const boundaryUsed = summariseWalletChainState(
      rows("wallet_a", 0, 20, [19]),
      [],
    );
    const unusedTail = summariseWalletChainState(
      rows("wallet_a", 0, 20, [0, 1, 2]),
      [],
    );
    const internalBoundary = summariseWalletChainState(
      rows("wallet_a", 1, 20, [19]),
      [],
    );

    expect(boundaryUsed.chains.external.gapProven).toBe(false);
    expect(boundaryUsed.offersExtension).toBe(true);
    expect(unusedTail.chains.external.gapProven).toBe(false);
    expect(unusedTail.offersExtension).toBe(true);
    expect(internalBoundary.offersExtension).toBe(true);
  });

  it("C8 — a chain a walk stopped on proves no gap and still offers the deeper scan", () => {
    const summary = summariseWalletChainState(
      [...rows("wallet_a", 0, 6, [0]), ...rows("wallet_a", 1, 20)],
      [],
    );

    expect(summary.chains.external.gapProven).toBe(false);
    expect(summary.chains.external.walkedTo).toBe(5);
    expect(summary.chains.internal.gapProven).toBe(true);
    expect(summary.offersExtension).toBe(true);
  });

  it("offers nothing once both chains have proven their twenty-address gap", () => {
    const summary = summariseWalletChainState(
      [...rows("wallet_a", 0, 40, [0, 1, 2]), ...rows("wallet_a", 1, 20)],
      [],
    );

    expect(summary.chains.external.gapProven).toBe(true);
    expect(summary.chains.internal.gapProven).toBe(true);
    expect(summary.offersExtension).toBe(false);
  });

  it("offers an extension at any depth while the gap is unproven", () => {
    const summary = summariseWalletChainState(
      rows("wallet_a", 0, 600, [599]),
      [],
    );

    expect(summary.chains.external.gapProven).toBe(false);
    expect(summary.chains.external.walkedTo).toBe(599);
    expect(summary.chains.external.boundaryState).toBe(
      "limitReachedBoundaryUsed",
    );
    expect(summary.offersExtension).toBe(true);
  });

  it("derives each chain's boundary state from its stored rows", () => {
    const summary = summariseWalletChainState(
      [...rows("wallet_a", 0, 40, [0, 1, 2]), ...rows("wallet_a", 1, 20, [19])],
      [],
    );

    expect(summary.chains.external.boundaryState).toBe("complete");
    expect(summary.chains.internal.boundaryState).toBe(
      "limitReachedBoundaryUsed",
    );
  });

  it("reads the coverage instant the walk recorded, and null when it has none", () => {
    const summary = summariseWalletChainState(
      rows("wallet_a", 0, 20, [0]),
      [],
      [
        {
          id: "wallet_a:0",
          walletId: "wallet_a",
          chain: 0,
          coveredAt: 1_700_000_000_000,
        },
      ],
    );

    expect(summary.chains.external.coveredAt).toBe(1_700_000_000_000);
    expect(summary.chains.internal.coveredAt).toBeNull();
  });

  it("names the wallets whose stored rows have not proven a chain's gap", () => {
    const unproven = summariseWalletChainState(
      [...rows("wallet_a", 0, 20, [0]), ...rows("wallet_a", 1, 20)],
      [],
    );
    const proven = summariseWalletChainState(
      [...rows("wallet_b", 0, 40, [0, 1, 2]), ...rows("wallet_b", 1, 20)],
      [],
    );
    const source = (id: string) => ({
      id,
      kind: "wallet" as const,
      label: id,
      status: "active" as const,
      lastSyncedAt: null,
      lastError: null,
      createdAt: 0,
      updatedAt: 0,
    });

    expect(
      deriveWalletShortWalks([source("wallet_a"), source("wallet_b")], {
        wallet_a: unproven,
        wallet_b: proven,
      }),
    ).toEqual([{ sourceId: "wallet_a", label: "wallet_a", unprovenChains: 1 }]);
  });

  it("measures the unused run from the highest used index, whatever order the rows arrive in", () => {
    const reversed = [...rows("wallet_a", 0, 40, [0, 25])].reverse();

    const summary = summariseWalletChainState(reversed, []);

    expect(summary.chains.external.walkedTo).toBe(39);
    expect(summary.chains.external.gapProven).toBe(false);
    expect(summary.offersExtension).toBe(true);
  });

  it("adds a wallet's two chains together", () => {
    const addresses = [
      ...rows("wallet_a", 0, 40, [0]),
      ...rows("wallet_a", 1, 40, [1]),
    ];
    const utxos = [
      utxoRow("wallet_a", 0, 10_000, 0, 0),
      utxoRow("wallet_a", 1, 5_000, 0, 1),
    ];

    expect(summariseWalletChainState(addresses, utxos)).toMatchObject({
      addresses: 80,
      outputs: 2,
      sats: 15_000,
    });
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

  it("summarises stored bc1p address rows and their unspent outputs", async () => {
    const walletId = "wallet_taproot";
    const account = {
      descriptor: DEMO_BIP86_XPUB_DESCRIPTOR,
      accountType: "taproot",
    } as const;
    const taprootRow = (chain: 0 | 1, index: number): Address => ({
      ...addressRow(walletId, chain, index, index === 0),
      address: deriveAddress(account, chain, index).address,
    });
    const addresses = [
      ...Array.from({ length: 20 }, (_, index) => taprootRow(0, index)),
      ...Array.from({ length: 20 }, (_, index) => taprootRow(1, index)),
    ];

    expect(addresses.every((row) => row.address.startsWith("bc1p"))).toBe(true);

    await recordAddresses(addresses);
    await recordUtxos([
      utxoRow(walletId, 0, 42_000),
      utxoRow(walletId, 1, 8_000, 1, 1, {
        spentByTxid: "b".repeat(64),
        spentBlockHeight: 800_001,
        spentBlockTime: 1_700_000_100_000,
      }),
    ]);

    const summaries = await readWalletSummaries([walletId]);

    expect(summaries[walletId]).toMatchObject({
      addresses: 40,
      outputs: 1,
      sats: 42_000,
    });
  });

  it("excludes a spent row written through recordUtxos and keeps it stored", async () => {
    await recordAddresses(rows("wallet_a", 0, 20, [0]));
    await recordUtxos([
      utxoRow("wallet_a", 0, 10_000, 0),
      utxoRow("wallet_a", 0, 20_000, 1, 0, {
        blockHeight: 800_000,
        blockTime: 1_700_000_000_000,
        spentByTxid: "b".repeat(64),
        spentBlockHeight: 800_001,
        spentBlockTime: 1_700_000_100_000,
        spentFeeSats: 1_000,
      }),
    ]);

    const summaries = await readWalletSummaries(["wallet_a"]);

    expect(summaries.wallet_a).toMatchObject({ outputs: 1, sats: 10_000 });
    const stored = await listUtxos("wallet_a");
    expect(stored).toHaveLength(2);
    expect(stored.map((utxo) => utxo.valueSats).sort()).toEqual([
      10_000, 20_000,
    ]);
  });
});
