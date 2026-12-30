import { bech32 } from "@scure/base";
import { HDKey } from "@scure/bip32";
import { describe, expect, it } from "vitest";
import { addressSchema } from "../contract";
import {
  DEMO_BIP44_XPUB_DESCRIPTOR,
  DEMO_BIP49_YPUB_DESCRIPTOR,
  DEMO_BIP86_XPUB_DESCRIPTOR,
  DEMO_TRUNCATED_DESCRIPTOR,
  DEMO_VPUB_DESCRIPTOR,
  DEMO_WALLET_DESCRIPTOR,
  DEMO_XPUB_DESCRIPTOR,
  DEMO_YPUB_DESCRIPTOR,
} from "../fixtures";
import { deriveAddress, parseAccountKey, type WalletChain } from "./bip84";

const ACCOUNT = {
  descriptor: DEMO_WALLET_DESCRIPTOR,
  accountType: "nativeSegwit",
} as const;

const XPUB_ACCOUNT = {
  descriptor: DEMO_XPUB_DESCRIPTOR,
  accountType: "nativeSegwit",
} as const;

const LEGACY_ACCOUNT = {
  descriptor: DEMO_BIP44_XPUB_DESCRIPTOR,
  accountType: "legacy",
} as const;

const NESTED_ACCOUNT = {
  descriptor: DEMO_BIP49_YPUB_DESCRIPTOR,
  accountType: "nestedSegwit",
} as const;

const TAPROOT_ACCOUNT = {
  descriptor: DEMO_BIP86_XPUB_DESCRIPTOR,
  accountType: "taproot",
} as const;

const CHAINS = [0, 1] as const;
const INDICES = [0, 1, 2] as const;

const P2WPKH_ADDRESS_LENGTH = 42;
const WITNESS_V0_PROGRAM_BYTES = 20;

const BIP84_VECTORS = [
  {
    chain: 0,
    index: 0,
    address: "bc1qcr8te4kr609gcawutmrza0j4xv80jy8z306fyu",
    derivationPath: "0/0",
  },
  {
    chain: 0,
    index: 1,
    address: "bc1qnjg0jd8228aq7egyzacy8cys3knf9xvrerkf9g",
    derivationPath: "0/1",
  },
  {
    chain: 1,
    index: 0,
    address: "bc1q8c6fshw2dlwun7ekn9qwf37cu2rn755upcp6el",
    derivationPath: "1/0",
  },
] as const;

const BIP44_VECTORS = [
  {
    chain: 0,
    index: 0,
    address: "1LqBGSKuX5yYUonjxT5qGfpUsXKYYWeabA",
    derivationPath: "0/0",
  },
  {
    chain: 1,
    index: 0,
    address: "1J3J6EvPrv8q6AC3VCjWV45Uf3nssNMRtH",
    derivationPath: "1/0",
  },
] as const;

const BIP49_VECTORS = [
  {
    chain: 0,
    index: 0,
    address: "37VucYSaXLCAsxYyAPfbSi9eh4iEcbShgf",
    derivationPath: "0/0",
  },
  {
    chain: 1,
    index: 0,
    address: "34K56kSjgUCUSD8GTtuF7c9Zzwokbs6uZ7",
    derivationPath: "1/0",
  },
] as const;

const REFUSED_DESCRIPTORS = [
  {
    label: "a nested segwit ypub declared native segwit",
    descriptor: DEMO_YPUB_DESCRIPTOR,
    accountType: "nativeSegwit",
    reason: /does not match the declared account type/,
  },
  {
    label: "a zpub declared legacy",
    descriptor: DEMO_WALLET_DESCRIPTOR,
    accountType: "legacy",
    reason: /does not match the declared account type/,
  },
  {
    label: "a zpub declared taproot",
    descriptor: DEMO_WALLET_DESCRIPTOR,
    accountType: "taproot",
    reason: /does not match the declared account type/,
  },
  {
    label: "a ypub declared taproot",
    descriptor: DEMO_YPUB_DESCRIPTOR,
    accountType: "taproot",
    reason: /does not match the declared account type/,
  },
  {
    label: "a testnet vpub",
    descriptor: DEMO_VPUB_DESCRIPTOR,
    accountType: "nativeSegwit",
    reason: /mainnet zpub, ypub or xpub/,
  },
  {
    label: "a truncated key",
    descriptor: DEMO_TRUNCATED_DESCRIPTOR,
    accountType: "nativeSegwit",
    reason: /decodable extended public key/,
  },
  {
    label: "text that is not base58",
    descriptor: "zpub0OIl0OIl",
    accountType: "nativeSegwit",
    reason: /decodable extended public key/,
  },
] as const;

const deriveBothChains = () =>
  CHAINS.flatMap((chain) =>
    INDICES.map((index) => deriveAddress(ACCOUNT, chain, index)),
  );

describe("deriveAddress", () => {
  it("derives BIP44 mainnet P2PKH addresses for both chains", () => {
    for (const vector of BIP44_VECTORS) {
      expect(deriveAddress(LEGACY_ACCOUNT, vector.chain, vector.index)).toEqual(
        vector,
      );
    }
  });

  it("derives BIP49 mainnet P2SH-P2WPKH addresses for both chains", () => {
    for (const vector of BIP49_VECTORS) {
      expect(deriveAddress(NESTED_ACCOUNT, vector.chain, vector.index)).toEqual(
        vector,
      );
    }
  });

  it("derives BIP86 mainnet P2TR addresses for both chains", () => {
    expect(deriveAddress(TAPROOT_ACCOUNT, 0, 0)).toEqual({
      chain: 0,
      index: 0,
      address: "bc1p5cyxnuxmeuwuvkwfem96lqzszd02n6xdcjrs20cac6yqjjwudpxqkedrcr",
      derivationPath: "0/0",
    });
    expect(deriveAddress(TAPROOT_ACCOUNT, 1, 0)).toEqual({
      chain: 1,
      index: 0,
      address: "bc1p3qkhfews2uk44qtvauqyr2ttdsw7svhkl9nkm9s9c3x4ax5h60wqwruhk7",
      derivationPath: "1/0",
    });
  });

  it.each(BIP84_VECTORS)(
    "derives the published BIP84 vector for chain $chain index $index",
    ({ chain, index, address, derivationPath }) => {
      expect(deriveAddress(ACCOUNT, chain, index)).toEqual({
        chain,
        index,
        address,
        derivationPath,
      });
    },
  );

  it("derives indices 0 to 2 on both chains as distinct mainnet P2WPKH addresses", () => {
    const points = deriveBothChains();

    expect(points).toHaveLength(CHAINS.length * INDICES.length);
    expect(new Set(points.map((point) => point.address)).size).toBe(
      points.length,
    );

    for (const point of points) {
      const decoded = bech32.decode(point.address);

      expect(decoded.prefix).toBe("bc");
      expect(decoded.words[0]).toBe(0);
      expect(bech32.fromWords(decoded.words.slice(1))).toHaveLength(
        WITNESS_V0_PROGRAM_BYTES,
      );
    }
  });

  it("names the chain and the index in the derivation path of every address", () => {
    const points = deriveBothChains();

    expect(new Set(points.map((point) => point.derivationPath)).size).toBe(
      points.length,
    );

    for (const point of points) {
      expect(point.derivationPath).toBe(`${point.chain}/${point.index}`);
    }
  });

  it("reports the chain and the index it was asked for, contiguous from zero", () => {
    for (const chain of CHAINS) {
      const points = INDICES.map((index) =>
        deriveAddress(ACCOUNT, chain, index),
      );

      expect(points.map((point) => point.chain)).toEqual([chain, chain, chain]);
      expect(points.map((point) => point.index)).toEqual([...INDICES]);
    }
  });

  it("derives the same address space from a zpub and the same key labelled xpub", () => {
    for (const chain of CHAINS) {
      for (const index of INDICES) {
        expect(deriveAddress(XPUB_ACCOUNT, chain, index)).toEqual(
          deriveAddress(ACCOUNT, chain, index),
        );
      }
    }
  });

  it.each(REFUSED_DESCRIPTORS)(
    "refuses $label and names the cause",
    ({ descriptor, accountType, reason }) => {
      expect(() => deriveAddress({ descriptor, accountType }, 0, 0)).toThrow(
        reason,
      );
    },
  );

  it("derives a point the contract's address schema accepts once used is known", () => {
    const point = deriveAddress(ACCOUNT, 0, 0);

    expect(
      addressSchema.omit({ id: true, walletId: true }).parse({
        ...point,
        used: true,
      }),
    ).toEqual({ ...point, used: true });
  });

  it("produces addresses of the native segwit length", () => {
    for (const point of deriveBothChains()) {
      expect(point.address).toHaveLength(P2WPKH_ADDRESS_LENGTH);
      expect(point.address.startsWith("bc1q")).toBe(true);
    }
  });

  it.each(CHAINS)("returns rather than resolves on chain %i", (chain) => {
    expect(deriveAddress(ACCOUNT, chain as WalletChain, 0)).not.toBeInstanceOf(
      Promise,
    );
  });
});

describe("parseAccountKey", () => {
  it("reconstructs the account key the library decodes from the same xpub", () => {
    const accountKey = parseAccountKey(ACCOUNT);
    const libraryKey = HDKey.fromExtendedKey(DEMO_XPUB_DESCRIPTOR);

    expect(accountKey.depth).toBe(3);
    expect(accountKey.index).toBe(libraryKey.index);
    expect(accountKey.parentFingerprint).toBe(libraryKey.parentFingerprint);
    expect(accountKey.chainCode).toEqual(libraryKey.chainCode);
    expect(accountKey.publicKey).toEqual(libraryKey.publicKey);
  });
});
