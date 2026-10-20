import { describe, expect, it } from "vitest";
import type { Address } from "../contract";
import { observeAddress, observeUtxo } from "./observe";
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

describe("observeAddress", () => {
  it("stores a first observation as given, used false included", () => {
    const incoming = makeAddress({ used: false });

    expect(observeAddress(undefined, incoming)).toEqual(incoming);
  });

  it("never downgrades a stored used true with an incoming false", () => {
    const stored = makeAddress({ used: true });

    expect(observeAddress(stored, makeAddress({ used: false })).used).toBe(
      true,
    );
  });

  it("keeps used false when neither observation saw the address used", () => {
    const stored = makeAddress({ used: false });

    expect(observeAddress(stored, makeAddress({ used: false })).used).toBe(
      false,
    );
  });

  it("records an incoming used true over a stored false", () => {
    const stored = makeAddress({ used: false });

    expect(observeAddress(stored, makeAddress({ used: true })).used).toBe(true);
  });

  it("takes the incoming address, path and index", () => {
    const stored = makeAddress({
      address: "bc1qold",
      derivationPath: "m/84'/0'/0'/0/0",
    });
    const incoming = makeAddress({
      address: "bc1qnew",
      derivationPath: "m/84'/0'/0'/0/9",
      index: 9,
    });

    const observed = observeAddress(stored, incoming);

    expect(observed.address).toBe("bc1qnew");
    expect(observed.derivationPath).toBe("m/84'/0'/0'/0/9");
    expect(observed.index).toBe(9);
    expect(observed.id).toBe("wallet_a:0:0");
  });
});

describe("observeUtxo", () => {
  it("stores a first observation as given, an unconfirmed output included", () => {
    const incoming = makeUtxo({ blockHeight: null, blockTime: null });

    expect(observeUtxo(undefined, incoming)).toEqual(incoming);
  });

  it("keeps a recorded linkedEventId when the incoming write carries null", () => {
    const stored = makeUtxo({ linkedEventId: "evt_funding" });

    expect(
      observeUtxo(stored, makeUtxo({ linkedEventId: null })).linkedEventId,
    ).toBe("evt_funding");
  });

  it("stores a non-null incoming linkedEventId", () => {
    const stored = makeUtxo({ linkedEventId: null });

    expect(
      observeUtxo(stored, makeUtxo({ linkedEventId: "evt_funding" }))
        .linkedEventId,
    ).toBe("evt_funding");
  });

  it("takes the incoming confirmation state over the stored one", () => {
    const stored = makeUtxo({ blockHeight: null, blockTime: null });
    const incoming = makeUtxo({
      blockHeight: 800_000,
      blockTime: 1_700_000_000_000,
    });

    const observed = observeUtxo(stored, incoming);

    expect(observed.blockHeight).toBe(800_000);
    expect(observed.blockTime).toBe(1_700_000_000_000);
  });
});
