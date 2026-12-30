import { base58, hex } from "@scure/base";
import { describe, expect, it } from "vitest";
import {
  DEMO_BIP44_XPUB_DESCRIPTOR,
  DEMO_BIP49_YPUB_DESCRIPTOR,
  DEMO_BIP86_XPUB_DESCRIPTOR,
  DEMO_CORRUPTED_DESCRIPTOR,
  DEMO_NON_ACCOUNT_DESCRIPTOR,
  DEMO_SECOND_ACCOUNT_DESCRIPTOR,
  DEMO_TRUNCATED_DESCRIPTOR,
  DEMO_VPUB_DESCRIPTOR,
  DEMO_WALLET_DESCRIPTOR,
  DEMO_XPUB_DESCRIPTOR,
  DEMO_YPUB_DESCRIPTOR,
} from "../fixtures";
import { descriptorKeyMaterial, validateDescriptor } from "./descriptor";

const NATIVE_SEGWIT = {
  accountType: "nativeSegwit",
  confirmedPrefix: false,
} as const;
const CONFIRMED_XPUB = {
  accountType: "nativeSegwit",
  confirmedPrefix: true,
} as const;
const LEGACY_XPUB = {
  accountType: "legacy",
  confirmedPrefix: false,
} as const;
const CONFIRMED_LEGACY_XPUB = {
  accountType: "legacy",
  confirmedPrefix: true,
} as const;
const NESTED_SEGWIT = {
  accountType: "nestedSegwit",
  confirmedPrefix: false,
} as const;
const TAPROOT_XPUB = {
  accountType: "taproot",
  confirmedPrefix: false,
} as const;
const CONFIRMED_TAPROOT_XPUB = {
  accountType: "taproot",
  confirmedPrefix: true,
} as const;

describe("validateDescriptor", () => {
  it("accepts a native segwit account key", () => {
    expect(validateDescriptor(DEMO_WALLET_DESCRIPTOR, NATIVE_SEGWIT)).toEqual({
      valid: true,
      prefix: "zpub",
      accountType: "nativeSegwit",
      scriptType: "p2wpkh",
    });
  });

  it("ignores surrounding whitespace from a paste", () => {
    expect(
      validateDescriptor(`  ${DEMO_WALLET_DESCRIPTOR}\n`, NATIVE_SEGWIT),
    ).toMatchObject({ valid: true, scriptType: "p2wpkh" });
  });

  it("asks for confirmation before treating an xpub as native segwit", () => {
    expect(validateDescriptor(DEMO_XPUB_DESCRIPTOR, NATIVE_SEGWIT)).toEqual({
      valid: false,
      reason: "unconfirmedPrefix",
      detectedPrefix: "xpub",
    });
  });

  it("accepts a confirmed xpub, which is how Ledger Live labels a zpub", () => {
    expect(validateDescriptor(DEMO_XPUB_DESCRIPTOR, CONFIRMED_XPUB)).toEqual({
      valid: true,
      prefix: "xpub",
      accountType: "nativeSegwit",
      scriptType: "p2wpkh",
    });
  });

  it("accepts a legacy xpub once confirmed", () => {
    expect(
      validateDescriptor(DEMO_BIP44_XPUB_DESCRIPTOR, CONFIRMED_LEGACY_XPUB),
    ).toEqual({
      valid: true,
      prefix: "xpub",
      accountType: "legacy",
      scriptType: "p2pkh",
    });
  });

  it("refuses a legacy xpub until it is confirmed", () => {
    expect(validateDescriptor(DEMO_BIP44_XPUB_DESCRIPTOR, LEGACY_XPUB)).toEqual(
      {
        valid: false,
        reason: "unconfirmedPrefix",
        detectedPrefix: "xpub",
      },
    );
  });

  it("accepts a nested segwit ypub", () => {
    expect(
      validateDescriptor(DEMO_BIP49_YPUB_DESCRIPTOR, NESTED_SEGWIT),
    ).toEqual({
      valid: true,
      prefix: "ypub",
      accountType: "nestedSegwit",
      scriptType: "p2sh-p2wpkh",
    });
  });

  it("asks for confirmation before treating an xpub as nested segwit", () => {
    expect(
      validateDescriptor(DEMO_XPUB_DESCRIPTOR, {
        accountType: "nestedSegwit",
        confirmedPrefix: false,
      }),
    ).toEqual({
      valid: false,
      reason: "unconfirmedPrefix",
      detectedPrefix: "xpub",
    });
    expect(
      validateDescriptor(DEMO_XPUB_DESCRIPTOR, {
        accountType: "nestedSegwit",
        confirmedPrefix: true,
      }),
    ).toEqual({
      valid: true,
      prefix: "xpub",
      accountType: "nestedSegwit",
      scriptType: "p2sh-p2wpkh",
    });
  });

  it("accepts a taproot xpub once confirmed", () => {
    expect(
      validateDescriptor(DEMO_BIP86_XPUB_DESCRIPTOR, TAPROOT_XPUB),
    ).toEqual({
      valid: false,
      reason: "unconfirmedPrefix",
      detectedPrefix: "xpub",
    });
    expect(
      validateDescriptor(DEMO_BIP86_XPUB_DESCRIPTOR, CONFIRMED_TAPROOT_XPUB),
    ).toEqual({
      valid: true,
      prefix: "xpub",
      accountType: "taproot",
      scriptType: "p2tr",
    });
  });

  it("refuses a zpub or ypub declared taproot regardless of confirmation", () => {
    for (const descriptor of [
      DEMO_WALLET_DESCRIPTOR,
      DEMO_BIP49_YPUB_DESCRIPTOR,
    ]) {
      for (const confirmedPrefix of [false, true]) {
        expect(
          validateDescriptor(descriptor, {
            accountType: "taproot",
            confirmedPrefix,
          }),
        ).toEqual({
          valid: false,
          reason: "prefixMismatch",
          detectedPrefix:
            descriptor === DEMO_WALLET_DESCRIPTOR ? "zpub" : "ypub",
        });
      }
    }
  });

  it("accepts every declared account type with a matching or confirmed key", () => {
    const cases = [
      {
        accountType: "nativeSegwit",
        descriptor: DEMO_WALLET_DESCRIPTOR,
        confirmedPrefix: false,
        scriptType: "p2wpkh",
      },
      {
        accountType: "nestedSegwit",
        descriptor: DEMO_BIP49_YPUB_DESCRIPTOR,
        confirmedPrefix: false,
        scriptType: "p2sh-p2wpkh",
      },
      {
        accountType: "legacy",
        descriptor: DEMO_BIP44_XPUB_DESCRIPTOR,
        confirmedPrefix: true,
        scriptType: "p2pkh",
      },
      {
        accountType: "taproot",
        descriptor: DEMO_BIP86_XPUB_DESCRIPTOR,
        confirmedPrefix: true,
        scriptType: "p2tr",
      },
    ] as const;

    for (const entry of cases) {
      expect(
        validateDescriptor(entry.descriptor, {
          accountType: entry.accountType,
          confirmedPrefix: entry.confirmedPrefix,
        }),
      ).toMatchObject({
        valid: true,
        accountType: entry.accountType,
        scriptType: entry.scriptType,
      });
    }
  });

  it("refuses a zpub when another account type is declared", () => {
    for (const accountType of ["nestedSegwit", "legacy", "taproot"] as const) {
      expect(
        validateDescriptor(DEMO_WALLET_DESCRIPTOR, {
          accountType,
          confirmedPrefix: true,
        }),
      ).toEqual({
        valid: false,
        reason: "prefixMismatch",
        detectedPrefix: "zpub",
      });
    }
  });

  it("refuses a ypub declared native segwit", () => {
    for (const accountType of ["nativeSegwit", "legacy", "taproot"] as const) {
      expect(
        validateDescriptor(DEMO_YPUB_DESCRIPTOR, {
          accountType,
          confirmedPrefix: true,
        }),
      ).toEqual({
        valid: false,
        reason: "prefixMismatch",
        detectedPrefix: "ypub",
      });
    }
  });

  it("refuses a testnet key declared taproot", () => {
    expect(validateDescriptor(DEMO_VPUB_DESCRIPTOR, TAPROOT_XPUB)).toEqual({
      valid: false,
      reason: "wrongNetwork",
      detectedPrefix: "vpub",
    });
  });

  it("rejects a testnet key", () => {
    expect(validateDescriptor(DEMO_VPUB_DESCRIPTOR, NATIVE_SEGWIT)).toEqual({
      valid: false,
      reason: "wrongNetwork",
      detectedPrefix: "vpub",
    });
  });

  it("rejects a key that does not sit at depth 3, because it is not an account", () => {
    expect(
      validateDescriptor(DEMO_NON_ACCOUNT_DESCRIPTOR, NATIVE_SEGWIT),
    ).toEqual({
      valid: false,
      reason: "notAccountLevel",
      detectedPrefix: "zpub",
    });
  });

  it("rejects a key that fails its checksum", () => {
    expect(
      validateDescriptor(DEMO_CORRUPTED_DESCRIPTOR, NATIVE_SEGWIT),
    ).toEqual({
      valid: false,
      reason: "checksumMismatch",
      detectedPrefix: "zpub",
    });
  });

  it("rejects a prefix retyped onto a key whose checksum does not cover it", () => {
    const retyped = `zpub${DEMO_XPUB_DESCRIPTOR.slice(4)}`;

    expect(validateDescriptor(retyped, CONFIRMED_XPUB)).toEqual({
      valid: false,
      reason: "checksumMismatch",
      detectedPrefix: "zpub",
    });
  });

  it("reports a corrupt key as corrupted before reading its prefix", () => {
    const corruptYpub = `ypub${DEMO_WALLET_DESCRIPTOR.slice(4)}`;

    expect(validateDescriptor(corruptYpub, NATIVE_SEGWIT)).toEqual({
      valid: false,
      reason: "checksumMismatch",
      detectedPrefix: "ypub",
    });
  });

  it("rejects a truncated key", () => {
    expect(
      validateDescriptor(DEMO_TRUNCATED_DESCRIPTOR, NATIVE_SEGWIT),
    ).toEqual({
      valid: false,
      reason: "malformed",
      detectedPrefix: "zpub",
    });
  });

  it("rejects a value whose prefix is not an extended key at all", () => {
    const notAKey = `seed${"a".repeat(110)}`;

    expect(validateDescriptor(notAKey, NATIVE_SEGWIT)).toEqual({
      valid: false,
      reason: "malformed",
      detectedPrefix: null,
    });
  });

  it("rejects a seed phrase", () => {
    const seedPhrase =
      "abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon about";

    expect(validateDescriptor(seedPhrase, NATIVE_SEGWIT)).toEqual({
      valid: false,
      reason: "malformed",
      detectedPrefix: null,
    });
  });

  it("rejects characters outside the base58 alphabet", () => {
    const withZero = `zpub0${DEMO_WALLET_DESCRIPTOR.slice(5)}`;

    expect(validateDescriptor(withZero, NATIVE_SEGWIT)).toEqual({
      valid: false,
      reason: "malformed",
      detectedPrefix: "zpub",
    });
  });

  it("rejects an empty value", () => {
    expect(validateDescriptor("", NATIVE_SEGWIT)).toEqual({
      valid: false,
      reason: "malformed",
      detectedPrefix: null,
    });
  });

  it("keeps the xpub and zpub fixtures on the same key, differing only by label", () => {
    const zpubBody = base58.decode(DEMO_WALLET_DESCRIPTOR).subarray(0, 78);
    const xpubBody = base58.decode(DEMO_XPUB_DESCRIPTOR).subarray(0, 78);
    const zpubVersion = zpubBody.subarray(0, 4);
    const xpubVersion = xpubBody.subarray(0, 4);

    expect(xpubBody.subarray(4)).toEqual(zpubBody.subarray(4));
    expect(xpubVersion).not.toEqual(zpubVersion);
  });
});

describe("descriptorKeyMaterial", () => {
  it("returns one key material for one account in either spelling", () => {
    expect(descriptorKeyMaterial(DEMO_WALLET_DESCRIPTOR)).toBe(
      descriptorKeyMaterial(DEMO_XPUB_DESCRIPTOR),
    );
    expect(
      descriptorKeyMaterial(`zpub${DEMO_XPUB_DESCRIPTOR.slice(4)}`),
    ).not.toBe(descriptorKeyMaterial(DEMO_XPUB_DESCRIPTOR));
  });

  it("carries the account's chain code and public key, and nothing else", () => {
    const payload = base58.decode(DEMO_WALLET_DESCRIPTOR);

    expect(descriptorKeyMaterial(DEMO_WALLET_DESCRIPTOR)).toBe(
      hex.encode(payload.subarray(13, 78)),
    );
  });

  it("returns different key material for two accounts of one seed", () => {
    expect(descriptorKeyMaterial(DEMO_SECOND_ACCOUNT_DESCRIPTOR)).not.toBe(
      descriptorKeyMaterial(DEMO_WALLET_DESCRIPTOR),
    );
  });

  it("returns null for a value that does not decode to an 82-byte payload", () => {
    expect(descriptorKeyMaterial("")).toBeNull();
    expect(descriptorKeyMaterial("zpub-descriptor")).toBeNull();
    expect(descriptorKeyMaterial("not a key at all")).toBeNull();
    expect(descriptorKeyMaterial(DEMO_TRUNCATED_DESCRIPTOR)).toBeNull();
  });

  it("trims the surrounding whitespace a paste carries", () => {
    expect(descriptorKeyMaterial(`  ${DEMO_WALLET_DESCRIPTOR}\n`)).toBe(
      descriptorKeyMaterial(DEMO_WALLET_DESCRIPTOR),
    );
  });
});
