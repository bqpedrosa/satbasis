import "fake-indexeddb/auto";
import {
  type Address,
  addressSchema,
  type ChainStateUtxo,
  chainStateUtxoSchema,
  makeAddressId,
  makeCoverageId,
  makeUtxoId,
  utxoSchema,
  type WalletCoverage,
} from "@satbasis/core";
import { beforeEach, describe, expect, it } from "vitest";
import { db } from "./client";
import {
  chainStateRepository,
  clearChainState,
  findAddressesByAddress,
  findUtxosByLinkedEvent,
  listAddresses,
  listCoverage,
  listUtxos,
  recordAddresses,
  recordCoverage,
  recordUtxos,
  removeWalletChainState,
} from "./index";

const makeAddress = (
  walletId: string,
  chain: 0 | 1,
  index: number,
  overrides: Partial<Address> = {},
): Address => ({
  id: makeAddressId({ walletId, chain, index }),
  walletId,
  chain,
  index,
  address: chain === 0 ? `bc1qexternal${index}` : `bc1qinternal${index}`,
  derivationPath: `m/84'/0'/0'/${chain}/${index}`,
  used: false,
  ...overrides,
});

const makeUtxo = (
  walletId: string,
  txid: string,
  vout: number,
  overrides: Partial<ChainStateUtxo> = {},
): ChainStateUtxo => ({
  id: makeUtxoId({ walletId, txid, vout }),
  walletId,
  addressId: makeAddressId({ walletId, chain: 0, index: 0 }),
  txid,
  vout,
  valueSats: 50_000,
  blockHeight: 800_000,
  blockTime: 1_700_000_000_000,
  linkedEventId: null,
  spentByTxid: null,
  spentBlockHeight: null,
  spentBlockTime: null,
  spentFeeSats: null,
  ...overrides,
});

beforeEach(async () => {
  await db.open();
  await clearChainState();
});

describe("recordAddresses and listAddresses", () => {
  it("round-trips every address field, used false and used true apart", async () => {
    const derived = makeAddress("wallet_a", 0, 0, { used: false });
    const spent = makeAddress("wallet_a", 1, 3, { used: true });

    await recordAddresses([derived, spent]);

    const stored = await listAddresses("wallet_a");

    expect(stored).toEqual([derived, spent]);
    expect(stored.map((row) => addressSchema.parse(row))).toEqual([
      derived,
      spent,
    ]);
  });

  it("stores every derived address including the trailing unused gap", async () => {
    const walked = Array.from({ length: 21 }, (_, index) =>
      makeAddress("wallet_a", 0, index, { used: index === 0 }),
    );

    await recordAddresses(walked);

    const stored = await listAddresses("wallet_a");

    expect(stored).toHaveLength(21);
    expect(stored.map((address) => address.index)).toEqual(
      Array.from({ length: 21 }, (_, index) => index),
    );
    expect(stored.at(-1)?.used).toBe(false);
  });

  it("updates a repeated key instead of duplicating it, without downgrading used", async () => {
    await recordAddresses([
      makeAddress("wallet_a", 0, 0, { address: "bc1qfirst", used: true }),
    ]);
    await recordAddresses([
      makeAddress("wallet_a", 0, 0, { address: "bc1qsecond", used: false }),
    ]);

    const stored = await listAddresses("wallet_a");

    expect(stored).toHaveLength(1);
    expect(stored[0]).toEqual(
      makeAddress("wallet_a", 0, 0, { address: "bc1qsecond", used: true }),
    );
  });

  it("lists only the wallet asked for", async () => {
    await recordAddresses([
      makeAddress("wallet_a", 0, 0),
      makeAddress("wallet_b", 0, 0),
    ]);

    expect(
      (await listAddresses("wallet_a")).map((row) => row.walletId),
    ).toEqual(["wallet_a"]);
  });

  it("orders by chain then index numerically, past index 9", async () => {
    await recordAddresses([
      makeAddress("wallet_a", 0, 10),
      makeAddress("wallet_a", 1, 0),
      makeAddress("wallet_a", 0, 9),
      makeAddress("wallet_a", 1, 1),
      makeAddress("wallet_a", 0, 2),
      makeAddress("wallet_a", 1, 2),
      makeAddress("wallet_a", 0, 0),
      makeAddress("wallet_a", 1, 10),
    ]);

    const order = (await listAddresses("wallet_a")).map(
      (address) => `${address.chain}:${address.index}`,
    );

    expect(order).toEqual([
      "0:0",
      "0:2",
      "0:9",
      "0:10",
      "1:0",
      "1:1",
      "1:2",
      "1:10",
    ]);
  });

  it("refuses a row whose id is not the key of its own fields", async () => {
    await expect(
      recordAddresses([makeAddress("wallet_a", 0, 0, { id: "wallet_a:0:1" })]),
    ).rejects.toThrow(
      "A stored address must be keyed by its wallet, chain and index",
    );

    expect(await db.addresses.count()).toBe(0);
  });

  it("stores nothing of a batch holding one malformed row", async () => {
    await expect(
      recordAddresses([
        makeAddress("wallet_a", 0, 0),
        makeAddress("wallet_a", 0, 1, { id: "not-a-key" }),
      ]),
    ).rejects.toThrow();

    expect(await db.addresses.count()).toBe(0);
  });

  it("writes nothing for an empty batch", async () => {
    await recordAddresses([makeAddress("wallet_a", 0, 0)]);

    await recordAddresses([]);

    expect(await listAddresses("wallet_a")).toHaveLength(1);
  });
});

describe("findAddressesByAddress", () => {
  it("returns one row per wallet over a shared address string", async () => {
    const shared = "bc1qsharedaddress";

    await recordAddresses([
      makeAddress("wallet_a", 0, 5, { address: shared }),
      makeAddress("wallet_b", 0, 5, { address: shared }),
      makeAddress("wallet_a", 0, 6),
    ]);

    const rows = await findAddressesByAddress(shared);

    expect(rows.map((row) => row.walletId).sort()).toEqual([
      "wallet_a",
      "wallet_b",
    ]);
    expect(rows.map((row) => row.id).sort()).toEqual([
      "wallet_a:0:5",
      "wallet_b:0:5",
    ]);
  });

  it("returns nothing for an address no wallet owns", async () => {
    await recordAddresses([makeAddress("wallet_a", 0, 0)]);

    expect(await findAddressesByAddress("bc1qunknown")).toEqual([]);
  });
});

describe("recordUtxos and listUtxos", () => {
  beforeEach(async () => {
    await recordAddresses([makeAddress("wallet_a", 0, 0)]);
  });

  it("round-trips every stored field including a null link", async () => {
    const utxo = makeUtxo("wallet_a", "tx1", 0);

    await recordUtxos([utxo]);

    const [stored] = await listUtxos("wallet_a");

    expect(stored).toEqual(utxo);
    expect(chainStateUtxoSchema.parse(stored)).toEqual(utxo);
    expect(utxoSchema.parse(stored)).toEqual({
      id: utxo.id,
      addressId: utxo.addressId,
      txid: utxo.txid,
      vout: utxo.vout,
      valueSats: utxo.valueSats,
      blockHeight: utxo.blockHeight,
      linkedEventId: utxo.linkedEventId,
    });
  });

  it("stores null blockHeight and blockTime for an unconfirmed output", async () => {
    const unconfirmed = makeUtxo("wallet_a", "tx_mempool", 1, {
      blockHeight: null,
      blockTime: null,
    });

    await recordUtxos([unconfirmed]);

    const [stored] = await listUtxos("wallet_a");

    expect(stored?.blockHeight).toBeNull();
    expect(stored?.blockTime).toBeNull();
  });

  it("stores both block fields for a confirmed output", async () => {
    const confirmed = makeUtxo("wallet_a", "tx_confirmed", 2, {
      blockHeight: 812_345,
      blockTime: 1_710_000_000_000,
    });

    await recordUtxos([confirmed]);

    const [stored] = await listUtxos("wallet_a");

    expect(stored?.blockHeight).toBe(812_345);
    expect(stored?.blockTime).toBe(1_710_000_000_000);
  });

  it("updates a repeated key instead of duplicating it", async () => {
    await recordUtxos([makeUtxo("wallet_a", "tx_same", 0)]);
    await recordUtxos([
      makeUtxo("wallet_a", "tx_same", 0, { valueSats: 61_000 }),
    ]);

    const stored = await listUtxos("wallet_a");

    expect(stored).toHaveLength(1);
    expect(stored[0]?.valueSats).toBe(61_000);
  });

  it("keeps a recorded linkedEventId when the write carries null", async () => {
    await recordUtxos([
      makeUtxo("wallet_a", "tx_link", 0, { linkedEventId: "evt_funding" }),
    ]);
    await recordUtxos([
      makeUtxo("wallet_a", "tx_link", 0, { linkedEventId: null }),
    ]);

    const [stored] = await listUtxos("wallet_a");

    expect(stored?.linkedEventId).toBe("evt_funding");
  });

  it("stores a non-null incoming linkedEventId", async () => {
    await recordUtxos([makeUtxo("wallet_a", "tx_link", 0)]);

    await recordUtxos([
      makeUtxo("wallet_a", "tx_link", 0, { linkedEventId: "evt_funding" }),
    ]);

    const [stored] = await listUtxos("wallet_a");

    expect(stored?.linkedEventId).toBe("evt_funding");
  });

  it("keeps a null-linked row reachable by key and by wallet", async () => {
    const unlinked = makeUtxo("wallet_a", "tx_unlinked", 0);

    await recordUtxos([unlinked]);

    expect(await db.utxos.get("wallet_a:tx_unlinked:0")).toEqual(unlinked);
    expect(await listUtxos("wallet_a")).toEqual([unlinked]);
  });

  it("refuses a utxo whose address belongs to another wallet", async () => {
    await recordAddresses([makeAddress("wallet_b", 0, 0)]);

    await expect(
      recordUtxos([
        makeUtxo("wallet_a", "tx_cross", 0, {
          addressId: makeAddressId({
            walletId: "wallet_b",
            chain: 0,
            index: 0,
          }),
        }),
      ]),
    ).rejects.toThrow(
      "A stored utxo must name an address row of the same wallet",
    );

    expect(await db.utxos.count()).toBe(0);
  });

  it("refuses a utxo whose addressId names no stored row", async () => {
    await expect(
      recordUtxos([
        makeUtxo("wallet_a", "tx_dangling", 0, {
          addressId: "wallet_a:0:99",
        }),
      ]),
    ).rejects.toThrow(
      "A stored utxo must name an address row of the same wallet",
    );

    expect(await db.utxos.count()).toBe(0);
  });

  it("refuses a row whose id is not the key of its own fields", async () => {
    await expect(
      recordUtxos([
        makeUtxo("wallet_a", "tx_bad", 0, { id: "wallet_a:tx_bad:1" }),
      ]),
    ).rejects.toThrow(
      "A stored utxo must be keyed by its wallet, transaction id and vout",
    );

    expect(await db.utxos.count()).toBe(0);
  });

  it("stores nothing of a batch holding one refused row", async () => {
    await expect(
      recordUtxos([
        makeUtxo("wallet_a", "tx_valid", 0),
        makeUtxo("wallet_a", "tx_other", 0, { addressId: "wallet_a:0:99" }),
      ]),
    ).rejects.toThrow();

    expect(await db.utxos.count()).toBe(0);
  });

  it("writes nothing for an empty batch", async () => {
    await recordUtxos([makeUtxo("wallet_a", "tx1", 0)]);

    await recordUtxos([]);

    expect(await listUtxos("wallet_a")).toHaveLength(1);
  });
});

describe("findUtxosByLinkedEvent", () => {
  beforeEach(async () => {
    await recordAddresses([makeAddress("wallet_a", 0, 0)]);
  });

  it("finds the row a recorded event produced", async () => {
    await recordUtxos([
      makeUtxo("wallet_a", "tx_linked", 0, { linkedEventId: "evt_receipt" }),
      makeUtxo("wallet_a", "tx_other", 0),
    ]);

    const linked = await findUtxosByLinkedEvent("evt_receipt");

    expect(linked.map((utxo) => utxo.id)).toEqual(["wallet_a:tx_linked:0"]);
  });

  it("finds nothing for an event no output links", async () => {
    await recordUtxos([makeUtxo("wallet_a", "tx_unlinked", 0)]);

    expect(await findUtxosByLinkedEvent("evt_unknown")).toEqual([]);
  });

  it("finds one link per wallet over a shared outpoint", async () => {
    await recordAddresses([makeAddress("wallet_b", 0, 0)]);
    await recordUtxos([
      makeUtxo("wallet_a", "tx_shared", 0, { linkedEventId: "evt_shared" }),
      makeUtxo("wallet_b", "tx_shared", 0, { linkedEventId: "evt_shared" }),
    ]);

    const linked = await findUtxosByLinkedEvent("evt_shared");

    expect(linked.map((utxo) => utxo.walletId).sort()).toEqual([
      "wallet_a",
      "wallet_b",
    ]);
  });
});

describe("two wallets over one descriptor", () => {
  beforeEach(async () => {
    await recordAddresses([
      makeAddress("wallet_a", 0, 0, { address: "bc1qsharedaddress" }),
      makeAddress("wallet_b", 0, 0, { address: "bc1qsharedaddress" }),
    ]);
  });

  it("stores the same outpoint as two rows with different ids", async () => {
    await recordUtxos([
      makeUtxo("wallet_a", "tx_shared", 0, { linkedEventId: "evt_shared" }),
      makeUtxo("wallet_b", "tx_shared", 0, { linkedEventId: "evt_shared" }),
    ]);

    const first = await listUtxos("wallet_a");
    const second = await listUtxos("wallet_b");

    expect(first).toHaveLength(1);
    expect(second).toHaveLength(1);
    expect(first[0]?.id).toBe("wallet_a:tx_shared:0");
    expect(second[0]?.id).toBe("wallet_b:tx_shared:0");
  });

  it("leaves the other wallet's row untouched when one is written", async () => {
    await recordUtxos([
      makeUtxo("wallet_a", "tx_shared", 0, { linkedEventId: "evt_a" }),
      makeUtxo("wallet_b", "tx_shared", 0, { linkedEventId: "evt_b" }),
    ]);

    await recordUtxos([
      makeUtxo("wallet_a", "tx_shared", 0, {
        valueSats: 1,
        linkedEventId: null,
      }),
    ]);

    const [second] = await listUtxos("wallet_b");

    expect(second).toEqual(
      makeUtxo("wallet_b", "tx_shared", 0, { linkedEventId: "evt_b" }),
    );
  });

  it("deletes only the wallet asked for", async () => {
    await recordUtxos([
      makeUtxo("wallet_a", "tx_shared", 0, { linkedEventId: "evt_shared" }),
      makeUtxo("wallet_b", "tx_shared", 0, { linkedEventId: "evt_shared" }),
    ]);

    await removeWalletChainState("wallet_a");

    expect(await listAddresses("wallet_a")).toEqual([]);
    expect(await listUtxos("wallet_a")).toEqual([]);
    expect(await listAddresses("wallet_b")).toHaveLength(1);
    expect(await listUtxos("wallet_b")).toHaveLength(1);
  });
});

describe("removeWalletChainState", () => {
  it("leaves the ledger, deposits, sources and strike keys untouched", async () => {
    await recordAddresses([makeAddress("wallet_a", 0, 0)]);
    await recordUtxos([makeUtxo("wallet_a", "tx1", 0)]);
    const ledgerBefore = {
      events: await db.events.toArray(),
      deposits: await db.deposits.toArray(),
      sources: await db.sources.toArray(),
      strikeKeys: await db["strike-keys"].toArray(),
    };

    await removeWalletChainState("wallet_a");

    expect(ledgerBefore.events.length).toBeGreaterThan(0);
    expect({
      events: await db.events.toArray(),
      deposits: await db.deposits.toArray(),
      sources: await db.sources.toArray(),
      strikeKeys: await db["strike-keys"].toArray(),
    }).toEqual(ledgerBefore);
    expect(await listAddresses("wallet_a")).toEqual([]);
    expect(await listUtxos("wallet_a")).toEqual([]);
  });
});

const makeCoverage = (
  walletId: string,
  chain: 0 | 1,
  coveredAt = 1_700_000_000_000,
): WalletCoverage => ({
  id: makeCoverageId({ walletId, chain }),
  walletId,
  chain,
  coveredAt,
});

describe("recordCoverage and listCoverage", () => {
  it("records one claim per chain and reads back only that wallet's claims", async () => {
    await recordCoverage([
      makeCoverage("wallet_a", 0),
      makeCoverage("wallet_b", 1),
    ]);

    expect(await listCoverage("wallet_a")).toEqual([
      makeCoverage("wallet_a", 0),
    ]);
    expect(await listCoverage("wallet_b")).toEqual([
      makeCoverage("wallet_b", 1),
    ]);
    expect(await listCoverage("wallet_c")).toEqual([]);
  });

  it("replaces a chain's claim with the newer instant", async () => {
    await recordCoverage([makeCoverage("wallet_a", 0, 100)]);

    await recordCoverage([makeCoverage("wallet_a", 0, 200)]);

    expect(await listCoverage("wallet_a")).toEqual([
      makeCoverage("wallet_a", 0, 200),
    ]);
  });

  it("refuses a claim whose id is not the wallet and chain it names", async () => {
    await expect(
      recordCoverage([{ ...makeCoverage("wallet_a", 0), id: "wallet_b:0" }]),
    ).rejects.toThrow();
    expect(await listCoverage("wallet_a")).toEqual([]);
  });

  it("drops a wallet's claims with the chain state it owns", async () => {
    await recordCoverage([
      makeCoverage("wallet_a", 0),
      makeCoverage("wallet_b", 0),
    ]);

    await removeWalletChainState("wallet_a");

    expect(await listCoverage("wallet_a")).toEqual([]);
    expect(await listCoverage("wallet_b")).toEqual([
      makeCoverage("wallet_b", 0),
    ]);
  });
});

describe("clearChainState", () => {
  it("empties both stores and survives closing and reopening the database", async () => {
    await recordAddresses([makeAddress("wallet_a", 0, 0)]);
    await recordUtxos([makeUtxo("wallet_a", "tx1", 0)]);
    await recordCoverage([makeCoverage("wallet_a", 0)]);

    await clearChainState();

    expect(await db.addresses.count()).toBe(0);
    expect(await db.utxos.count()).toBe(0);
    expect(await db.coverage.count()).toBe(0);

    db.close();
    await db.open();

    expect(await db.addresses.count()).toBe(0);
    expect(await db.utxos.count()).toBe(0);
    expect(await db.coverage.count()).toBe(0);
  });
});

describe("chainStateRepository", () => {
  it("reaches both stores through the port", async () => {
    const address = makeAddress("wallet_a", 0, 0);
    const utxo = makeUtxo("wallet_a", "tx_port", 0);

    const coverage = makeCoverage("wallet_a", 0);

    await chainStateRepository.recordAddresses([address]);
    await chainStateRepository.recordUtxos([utxo]);
    await chainStateRepository.recordCoverage([coverage]);

    expect(await chainStateRepository.listAddresses("wallet_a")).toEqual([
      address,
    ]);
    expect(await chainStateRepository.listUtxos("wallet_a")).toEqual([utxo]);
    expect(await chainStateRepository.listCoverage("wallet_a")).toEqual([
      coverage,
    ]);
    expect(
      await chainStateRepository.findAddressesByAddress(address.address),
    ).toEqual([address]);
    expect(
      await chainStateRepository.findUtxosByLinkedEvent("evt_none"),
    ).toEqual([]);

    await chainStateRepository.removeWalletChainState("wallet_a");
    expect(await chainStateRepository.listAddresses("wallet_a")).toEqual([]);
    expect(await chainStateRepository.listCoverage("wallet_a")).toEqual([]);

    await chainStateRepository.recordAddresses([address]);
    await chainStateRepository.recordCoverage([coverage]);
    await chainStateRepository.clear();
    expect(await chainStateRepository.listAddresses("wallet_a")).toEqual([]);
    expect(await chainStateRepository.listUtxos("wallet_a")).toEqual([]);
    expect(await chainStateRepository.listCoverage("wallet_a")).toEqual([]);
  });
});
