import {
  DEMO_WALLET_DESCRIPTOR,
  DEMO_XPUB_DESCRIPTOR,
  DEMO_YPUB_DESCRIPTOR,
} from "@zk-sats/core/fixtures";
import { describe, expect, it } from "vitest";
import {
  scanWalletDescriptor,
  validateStrikeKey,
  validateWalletDescriptor,
} from "./source-intake";

const NATIVE_SEGWIT = {
  accountType: "nativeSegwit",
  confirmedPrefix: false,
} as const;

describe("validateStrikeKey", () => {
  it("accepts a key long enough to be plausible", async () => {
    await expect(
      validateStrikeKey("fake-strike-key-for-tests"),
    ).resolves.toEqual({ valid: true });
  });

  it("rejects a value too short to be a key", async () => {
    await expect(validateStrikeKey("too-short-key")).resolves.toEqual({
      valid: false,
      reason: "rejected",
    });
  });

  it("ignores the whitespace around a paste", async () => {
    await expect(
      validateStrikeKey("  fake-strike-key-for-tests  "),
    ).resolves.toEqual({ valid: true });
  });
});

describe("validateWalletDescriptor", () => {
  it("accepts a native segwit account key", () => {
    expect(
      validateWalletDescriptor(DEMO_WALLET_DESCRIPTOR, NATIVE_SEGWIT),
    ).toMatchObject({
      valid: true,
      prefix: "zpub",
      accountType: "nativeSegwit",
      scriptType: "p2wpkh",
    });
  });

  it("asks for confirmation before reading an xpub as native segwit", () => {
    expect(
      validateWalletDescriptor(DEMO_XPUB_DESCRIPTOR, NATIVE_SEGWIT),
    ).toEqual({
      valid: false,
      reason: "unconfirmedPrefix",
      detectedPrefix: "xpub",
    });
  });

  it("accepts a confirmed xpub, which is how Ledger Live labels a zpub", () => {
    expect(
      validateWalletDescriptor(DEMO_XPUB_DESCRIPTOR, {
        accountType: "nativeSegwit",
        confirmedPrefix: true,
      }),
    ).toMatchObject({ valid: true, prefix: "xpub", scriptType: "p2wpkh" });
  });

  it("rejects a legacy account", () => {
    expect(
      validateWalletDescriptor(DEMO_YPUB_DESCRIPTOR, {
        accountType: "legacy",
        confirmedPrefix: true,
      }),
    ).toEqual({
      valid: false,
      reason: "unsupportedAccountType",
      detectedPrefix: "ypub",
    });
  });
});

describe("scanWalletDescriptor", () => {
  it("reports progress until the scan completes", async () => {
    const progress: string[] = [];
    const scan = await scanWalletDescriptor((step) =>
      progress.push(step.status),
    );

    expect(progress).toEqual(["scanning", "scanning", "scanning", "complete"]);
    expect(scan.status).toBe("complete");
    expect(scan.utxoCount).toBe(4);
    expect(scan.chains.internal.gapLimitReached).toBe(true);
  });

  it("runs without a progress listener", async () => {
    await expect(scanWalletDescriptor()).resolves.toMatchObject({
      status: "complete",
    });
  });
});
