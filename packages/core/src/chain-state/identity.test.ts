import { describe, expect, it } from "vitest";
import type { Address } from "../contract";
import { makeAddressId, makeUtxoId } from "./identity";
import type { ChainStateUtxo } from "./row";

const makeAddress = (overrides: Partial<Address> = {}): Address => ({
  id: "wallet_a:0:0",
  walletId: "wallet_a",
  chain: 0,
  index: 0,
  address: "bc1qexternal0",
  derivationPath: "m/84'/0'/0'/0/0",
  used: false,
  ...overrides,
});

const makeUtxo = (overrides: Partial<ChainStateUtxo> = {}): ChainStateUtxo => ({
  id: "wallet_a:tx1:0",
  walletId: "wallet_a",
  addressId: "wallet_a:0:0",
  txid: "tx1",
  vout: 0,
  valueSats: 50_000,
  blockHeight: 800_000,
  blockTime: 1_700_000_000_000,
  linkedEventId: null,
  ...overrides,
});

describe("makeAddressId", () => {
  it("composes wallet, chain and index with colons", () => {
    expect(makeAddressId(makeAddress())).toBe("wallet_a:0:0");
    expect(makeAddressId(makeAddress({ chain: 1, index: 10 }))).toBe(
      "wallet_a:1:10",
    );
  });

  it("gives two wallets over one descriptor different ids", () => {
    const address = "bc1qexternal0";

    expect(
      makeAddressId(makeAddress({ walletId: "wallet_a", address })),
    ).not.toBe(makeAddressId(makeAddress({ walletId: "wallet_b", address })));
  });

  it("keeps every component readable as a field of the row", () => {
    const row = makeAddress({ index: 7 });

    expect(makeAddressId(row)).toBe("wallet_a:0:7");
    expect(row.walletId).toBe("wallet_a");
    expect(row.chain).toBe(0);
    expect(row.index).toBe(7);
  });
});

describe("makeUtxoId", () => {
  it("composes wallet, txid and vout with colons", () => {
    expect(makeUtxoId(makeUtxo())).toBe("wallet_a:tx1:0");
    expect(makeUtxoId(makeUtxo({ vout: 12 }))).toBe("wallet_a:tx1:12");
  });

  it("gives the same outpoint in two wallets different ids", () => {
    expect(makeUtxoId(makeUtxo({ walletId: "wallet_a" }))).not.toBe(
      makeUtxoId(makeUtxo({ walletId: "wallet_b" })),
    );
  });

  it("keeps every component readable as a field of the row", () => {
    const row = makeUtxo({ vout: 3 });

    expect(makeUtxoId(row)).toBe("wallet_a:tx1:3");
    expect(row.walletId).toBe("wallet_a");
    expect(row.txid).toBe("tx1");
    expect(row.vout).toBe(3);
  });
});
