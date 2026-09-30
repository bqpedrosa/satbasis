import {
  DEMO_WALLET_DESCRIPTOR,
  DEMO_XPUB_DESCRIPTOR,
  DEMO_YPUB_DESCRIPTOR,
} from "@zk-sats/core/fixtures";
import { describe, expect, it } from "vitest";
import {
  importStrikeCsv,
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

describe("importStrikeCsv", () => {
  it("reports every file in the batch, in order", async () => {
    const reports = await importStrikeCsv(["a.csv", "b.csv", "c.csv"]);

    expect(reports.map((report) => report.fileName)).toEqual([
      "a.csv",
      "b.csv",
      "c.csv",
    ]);
  });

  it("carries unrecognised rows and every count for the first file", async () => {
    const [first] = await importStrikeCsv(["a.csv"]);

    expect(first?.imported).toBeGreaterThan(0);
    expect(first?.updated).toBeGreaterThan(0);
    expect(first?.skipped).toBeGreaterThan(0);
    expect(first?.duplicated).toBeGreaterThan(0);
    expect(first?.unrecognisedRows.length).toBeGreaterThan(0);
  });

  it("reports a clean file after the first", async () => {
    const [, second] = await importStrikeCsv(["a.csv", "b.csv"]);

    expect(second?.unrecognisedRows).toEqual([]);
    expect(second?.updated).toBe(0);
    expect(second?.duplicated).toBe(0);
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
