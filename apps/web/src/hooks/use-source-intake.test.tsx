import { act, renderHook } from "@testing-library/react";
import {
  DEMO_WALLET_DESCRIPTOR,
  DEMO_XPUB_DESCRIPTOR,
} from "@zk-sats/core/fixtures";
import { afterEach, describe, expect, it } from "vitest";
import { listSources } from "@/lib";
import { resetSourcesStore } from "../lib/sources-store";
import { createQueryWrapper } from "../test/query-wrapper";
import { useSourceIntake } from "./use-source-intake";

afterEach(() => {
  resetSourcesStore();
});

const labels = (): string[] => listSources().map((source) => source.label);

const renderIntake = () =>
  renderHook(() => useSourceIntake(), { wrapper: createQueryWrapper() });

describe("useSourceIntake", () => {
  it("adds a strike api source once the key is accepted", async () => {
    const { result } = renderIntake();

    await act(async () => {
      const submission = await result.current.submitStrikeKey({
        apiKey: "fake-strike-key-for-tests",
        label: "Strike live",
      });

      expect(submission.ok).toBe(true);
    });

    expect(labels()).toContain("Strike live");
  });

  it("does not add a source when strike rejects the key", async () => {
    const { result } = renderIntake();

    await act(async () => {
      const submission = await result.current.submitStrikeKey({
        apiKey: "nope",
        label: "Bad key",
      });

      expect(submission.ok).toBe(false);
    });

    expect(labels()).not.toContain("Bad key");
  });

  it("imports csv exports and adds one source", async () => {
    const { result } = renderIntake();

    await act(async () => {
      const submission = await result.current.submitStrikeCsv({
        fileNames: ["a.csv", "b.csv"],
        label: "Strike export",
      });

      expect(submission.reports).toHaveLength(2);
    });

    expect(labels()).toContain("Strike export");
  });

  it("refuses a descriptor that is not a zpub", async () => {
    const { result } = renderIntake();

    await act(async () => {
      const submission = await result.current.submitWalletDescriptor({
        descriptor: DEMO_XPUB_DESCRIPTOR,
        label: "Ledger cold",
        accountType: "nativeSegwit",
        confirmedPrefix: false,
        onProgress: () => {},
      });

      expect(submission.ok).toBe(false);
      expect(submission.ok === false && submission.validation).toEqual({
        valid: false,
        reason: "unconfirmedPrefix",
        detectedPrefix: "xpub",
      });
    });

    expect(labels()).not.toContain("Ledger cold");
  });

  it("adds a wallet from a confirmed xpub", async () => {
    const { result } = renderIntake();

    await act(async () => {
      const submission = await result.current.submitWalletDescriptor({
        descriptor: DEMO_XPUB_DESCRIPTOR,
        label: "Ledger",
        accountType: "nativeSegwit",
        confirmedPrefix: true,
        onProgress: () => {},
      });

      expect(submission.ok).toBe(true);
    });

    expect(labels()).toContain("Ledger");
  });

  it("refuses a legacy account rather than deriving from it", async () => {
    const { result } = renderIntake();

    await act(async () => {
      const submission = await result.current.submitWalletDescriptor({
        descriptor: DEMO_XPUB_DESCRIPTOR,
        label: "Old wallet",
        accountType: "legacy",
        confirmedPrefix: true,
        onProgress: () => {},
      });

      expect(submission.ok === false && submission.validation).toEqual({
        valid: false,
        reason: "unsupportedAccountType",
        detectedPrefix: "xpub",
      });
    });

    expect(labels()).not.toContain("Old wallet");
  });

  it("scans a zpub and adds the wallet", async () => {
    const { result } = renderIntake();

    await act(async () => {
      const submission = await result.current.submitWalletDescriptor({
        descriptor: DEMO_WALLET_DESCRIPTOR,
        label: "Ledger cold",
        accountType: "nativeSegwit",
        confirmedPrefix: false,
        onProgress: () => {},
      });

      expect(submission.ok).toBe(true);
      expect(submission.ok === true && submission.scan.status).toBe("complete");
    });

    expect(labels()).toContain("Ledger cold");
  });
});
