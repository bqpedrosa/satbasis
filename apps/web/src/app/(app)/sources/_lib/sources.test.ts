import { makeDemoSource, makeDemoWalletScan } from "@zk-sats/core/fixtures";
import { describe, expect, it } from "vitest";
import {
  getScanProgress,
  hasNoUsedAddresses,
  INTAKE_KINDS,
  NEW_ACCOUNT_ID,
  resolveAccountSelection,
  STATUS_VARIANTS,
  strikeAccounts,
} from "./sources";

describe("getScanProgress", () => {
  it("sums both chains against the combined gap limit", () => {
    expect(getScanProgress(makeDemoWalletScan())).toEqual({
      scanned: 40,
      total: 40,
      percent: 100,
    });
  });

  it("reports a partial scan", () => {
    const scan = makeDemoWalletScan({
      status: "scanning",
      chains: {
        external: {
          gapLimit: 20,
          scannedAddresses: 10,
          usedAddresses: 4,
          gapLimitReached: false,
          scanComplete: false,
        },
        internal: {
          gapLimit: 20,
          scannedAddresses: 0,
          usedAddresses: 0,
          gapLimitReached: false,
          scanComplete: false,
        },
      },
    });

    expect(getScanProgress(scan)).toEqual({
      scanned: 10,
      total: 40,
      percent: 25,
    });
  });
});

describe("hasNoUsedAddresses", () => {
  it("is false once either chain has been used", () => {
    expect(hasNoUsedAddresses(makeDemoWalletScan())).toBe(false);
  });

  it("is true when a completed scan found nothing used", () => {
    const scan = makeDemoWalletScan({
      utxoCount: 0,
      chains: {
        external: {
          gapLimit: 20,
          scannedAddresses: 20,
          usedAddresses: 0,
          gapLimitReached: false,
          scanComplete: true,
        },
        internal: {
          gapLimit: 20,
          scannedAddresses: 20,
          usedAddresses: 0,
          gapLimitReached: false,
          scanComplete: true,
        },
      },
    });

    expect(hasNoUsedAddresses(scan)).toBe(true);
  });

  it("is false while the scan is still running", () => {
    const scan = makeDemoWalletScan({
      status: "scanning",
      utxoCount: 0,
      chains: {
        external: {
          gapLimit: 20,
          scannedAddresses: 0,
          usedAddresses: 0,
          gapLimitReached: false,
          scanComplete: false,
        },
        internal: {
          gapLimit: 20,
          scannedAddresses: 0,
          usedAddresses: 0,
          gapLimitReached: false,
          scanComplete: false,
        },
      },
    });

    expect(hasNoUsedAddresses(scan)).toBe(false);
  });
});

describe("source screen constants", () => {
  it("offers one intake per feed, not one per storage kind", () => {
    expect(INTAKE_KINDS).toEqual(["strikeKey", "strikeCsv", "wallet"]);
  });

  it("has a badge variant for every status", () => {
    expect(STATUS_VARIANTS).toEqual({
      active: "secondary",
      syncing: "outline",
      error: "destructive",
      disconnected: "outline",
    });
  });
});

describe("strike account selection", () => {
  const newest = makeDemoSource({ id: "src_new", label: "Newest" });
  const older = makeDemoSource({ id: "src_old", label: "Older" });
  const wallet = makeDemoSource({ id: "src_wallet", kind: "wallet" });

  it("offers only strike accounts", () => {
    expect(
      strikeAccounts([newest, wallet, older]).map((source) => source.id),
    ).toEqual(["src_new", "src_old"]);
  });

  it("defaults to the newest account", () => {
    expect(resolveAccountSelection([newest, older], null)).toEqual({
      selectedId: "src_new",
      account: newest,
    });
  });

  it("keeps an explicit choice", () => {
    expect(resolveAccountSelection([newest, older], "src_old")).toEqual({
      selectedId: "src_old",
      account: older,
    });
  });

  it("creates a new account when asked to", () => {
    expect(resolveAccountSelection([newest], NEW_ACCOUNT_ID)).toEqual({
      selectedId: NEW_ACCOUNT_ID,
      account: null,
    });
  });

  it("creates a new account when none exists", () => {
    expect(resolveAccountSelection([], null)).toEqual({
      selectedId: NEW_ACCOUNT_ID,
      account: null,
    });
  });
});
