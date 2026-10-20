import { describe, expect, it } from "vitest";
import { addressSchema, utxoSchema } from "../contract";
import { type ChainStateUtxo, chainStateUtxoSchema } from "./row";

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

describe("chainStateUtxoSchema", () => {
  it("parses a row carrying every stored field unchanged", () => {
    const row = makeUtxo();

    expect(chainStateUtxoSchema.parse(row)).toEqual(row);
  });

  it("keeps the domain Utxo schema unchanged by the stored row", () => {
    const parsed = utxoSchema.parse(makeUtxo());

    expect(Object.keys(parsed).sort()).toEqual([
      "addressId",
      "blockHeight",
      "id",
      "linkedEventId",
      "txid",
      "valueSats",
      "vout",
    ]);
    expect(parsed).toEqual({
      id: "wallet_a:tx1:0",
      addressId: "wallet_a:0:0",
      txid: "tx1",
      vout: 0,
      valueSats: 50_000,
      blockHeight: 800_000,
      linkedEventId: null,
    });
  });

  it("stores null blockHeight and blockTime for an unconfirmed output", () => {
    const row = makeUtxo({ blockHeight: null, blockTime: null });

    expect(chainStateUtxoSchema.parse(row)).toEqual(row);
  });

  it("stores both block fields for a confirmed output", () => {
    const row = makeUtxo({
      blockHeight: 800_000,
      blockTime: 1_700_000_000_000,
    });

    const parsed = chainStateUtxoSchema.parse(row);

    expect(parsed.blockHeight).toBe(800_000);
    expect(parsed.blockTime).toBe(1_700_000_000_000);
  });

  it("treats zero as a real value rather than the unconfirmed sentinel", () => {
    const row = makeUtxo({ blockHeight: 0, blockTime: 0 });

    const parsed = chainStateUtxoSchema.parse(row);

    expect(parsed.blockHeight).toBe(0);
    expect(parsed.blockTime).toBe(0);
  });

  it("round-trips a millisecond blockTime unchanged", () => {
    expect(chainStateUtxoSchema.parse(makeUtxo()).blockTime).toBe(
      1_700_000_000_000,
    );
  });

  it.each([
    ["vout", 0.5],
    ["valueSats", 0.5],
    ["blockHeight", 0.5],
    ["blockTime", 0.5],
  ])("rejects a fractional %s", (field, value) => {
    expect(
      chainStateUtxoSchema.safeParse(makeUtxo({ [field]: value })).success,
    ).toBe(false);
  });

  it("requires a wallet id on the row", () => {
    expect(
      chainStateUtxoSchema.safeParse(makeUtxo({ walletId: "" })).success,
    ).toBe(false);
  });
});

describe("addressSchema", () => {
  it("round-trips the seven fields the contract declares", () => {
    const row = {
      id: "wallet_a:1:3",
      walletId: "wallet_a",
      chain: 1 as const,
      index: 3,
      address: "bc1qinternal3",
      derivationPath: "m/84'/0'/0'/1/3",
      used: true,
    };

    expect(addressSchema.parse(row)).toEqual(row);
  });

  it("keeps used false and used true as stored, one per index", () => {
    const base = {
      id: "wallet_a:0:1",
      walletId: "wallet_a",
      chain: 0 as const,
      index: 1,
      address: "bc1qexternal1",
      derivationPath: "m/84'/0'/0'/0/1",
    };

    expect(addressSchema.parse({ ...base, used: false }).used).toBe(false);
    expect(addressSchema.parse({ ...base, used: true }).used).toBe(true);
  });
});
