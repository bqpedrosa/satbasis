import { makeDemoSource, makeDemoWalletScan } from "@satbasis/core/fixtures";
import { describe, expect, it } from "vitest";
import {
  accountsOfKind,
  ageParts,
  getScanProgress,
  INTAKE_KINDS,
  NEW_ACCOUNT_ID,
  provesNoUsedAddresses,
  resolveAccountSelection,
  STATUS_VARIANTS,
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
          boundaryState: null,
        },
        internal: {
          gapLimit: 20,
          scannedAddresses: 0,
          usedAddresses: 0,
          boundaryState: null,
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

describe("provesNoUsedAddresses", () => {
  it("is false once either chain has been used", () => {
    expect(provesNoUsedAddresses(makeDemoWalletScan())).toBe(false);
  });

  it("is true when a completed scan found nothing used", () => {
    const scan = makeDemoWalletScan({
      utxoCount: 0,
      chains: {
        external: {
          gapLimit: 20,
          scannedAddresses: 20,
          usedAddresses: 0,
          boundaryState: "complete",
        },
        internal: {
          gapLimit: 20,
          scannedAddresses: 20,
          usedAddresses: 0,
          boundaryState: "complete",
        },
      },
    });

    expect(provesNoUsedAddresses(scan)).toBe(true);
  });

  it("C11 — is false when a chain stopped before it proved the gap", () => {
    const scan = makeDemoWalletScan({
      utxoCount: 0,
      chains: {
        external: {
          gapLimit: 20,
          scannedAddresses: 6,
          usedAddresses: 0,
          boundaryState: "inconclusive",
        },
        internal: {
          gapLimit: 20,
          scannedAddresses: 20,
          usedAddresses: 0,
          boundaryState: "complete",
        },
      },
    });

    expect(provesNoUsedAddresses(scan)).toBe(false);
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
          boundaryState: null,
        },
        internal: {
          gapLimit: 20,
          scannedAddresses: 0,
          usedAddresses: 0,
          boundaryState: null,
        },
      },
    });

    expect(provesNoUsedAddresses(scan)).toBe(false);
  });
});

describe("source screen constants", () => {
  it("offers one intake per feed, not one per storage kind", () => {
    expect(INTAKE_KINDS).toEqual([
      "strikeKey",
      "strikeCsv",
      "coinbaseCsv",
      "wallet",
    ]);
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

describe("account selection", () => {
  const newest = makeDemoSource({ id: "src_new", label: "Newest" });
  const older = makeDemoSource({ id: "src_old", label: "Older" });
  const wallet = makeDemoSource({ id: "src_wallet", kind: "wallet" });
  const coinbase = makeDemoSource({
    id: "src_coinbase",
    kind: "coinbase",
    label: "Coinbase",
  });

  it("offers only the intake's own kind", () => {
    expect(
      accountsOfKind([newest, wallet, coinbase, older], "strike").map(
        (source) => source.id,
      ),
    ).toEqual(["src_new", "src_old"]);
    expect(
      accountsOfKind([newest, wallet, coinbase, older], "coinbase").map(
        (source) => source.id,
      ),
    ).toEqual(["src_coinbase"]);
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

describe("ageParts", () => {
  const now = Date.UTC(2026, 9, 22, 12, 0);

  it("states minutes under an hour", () => {
    expect(ageParts(now - 5 * 60_000, now)).toEqual({
      unit: "minute",
      count: 5,
    });
  });

  it("states hours under a day", () => {
    expect(ageParts(now - 2 * 3_600_000, now)).toEqual({
      unit: "hour",
      count: 2,
    });
  });

  it("states whole days beyond a day", () => {
    expect(ageParts(now - 7 * 86_400_000, now)).toEqual({
      unit: "day",
      count: 7,
    });
  });

  it("derives the age from the two timestamps alone", () => {
    const from = now - 100 * 60_000;

    expect(ageParts(from, now)).toEqual({ unit: "hour", count: 2 });
    expect(ageParts(from, now - 20 * 60_000)).toEqual({
      unit: "hour",
      count: 1,
    });
  });

  it("never reports an age in the future", () => {
    expect(ageParts(now + 5 * 60_000, now)).toEqual({
      unit: "minute",
      count: 0,
    });
  });
});
