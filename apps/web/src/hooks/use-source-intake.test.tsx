import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, renderHook } from "@testing-library/react";
import {
  DEMO_WALLET_DESCRIPTOR,
  DEMO_XPUB_DESCRIPTOR,
  STRIKE_CSV_STATEMENT,
} from "@zk-sats/core/fixtures";
import type { ReactNode } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { readStrikeKey } from "@/lib/db";
import { listSources } from "@/lib/sources-store";
import { resetSourceStore } from "@/mocks/source-store";
import { useSourceIntake } from "./use-source-intake";

afterEach(async () => {
  vi.restoreAllMocks();
  await resetSourceStore();
});

const labels = async (): Promise<string[]> =>
  (await listSources()).map((source) => source.label);

const makeWrapper = () => {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });

  return {
    queryClient,
    wrapper: ({ children }: { children: ReactNode }) => (
      <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
    ),
  };
};

const renderIntake = () => {
  const { queryClient, wrapper } = makeWrapper();

  return { queryClient, ...renderHook(() => useSourceIntake(), { wrapper }) };
};

const KEY = "fake-strike-key-for-tests";

describe("useSourceIntake", () => {
  it("adds a strike api source once the key is accepted", async () => {
    const { result } = renderIntake();

    await act(async () => {
      const submission = await result.current.submitStrikeKey({
        apiKey: KEY,
        label: "Strike live",
        optIn: false,
      });

      expect(submission.ok).toBe(true);
    });

    expect(await labels()).toContain("Strike live");
  });

  it("stores the key only when the user opts in", async () => {
    const { result } = renderIntake();

    await act(async () => {
      const submission = await result.current.submitStrikeKey({
        apiKey: KEY,
        label: "Strike live",
        optIn: true,
      });

      expect(submission.ok).toBe(true);
      expect(submission.ok && (await readStrikeKey(submission.source.id))).toBe(
        KEY,
      );
    });
  });

  it("stores nothing when the user does not opt in", async () => {
    const { result } = renderIntake();

    await act(async () => {
      const submission = await result.current.submitStrikeKey({
        apiKey: KEY,
        label: "Strike live",
        optIn: false,
      });

      expect(submission.ok).toBe(true);
      expect(
        submission.ok && (await readStrikeKey(submission.source.id)),
      ).toBeNull();
    });
  });

  it("keeps the stored key out of the query and mutation cache", async () => {
    const { queryClient, result } = renderIntake();

    await act(async () => {
      await result.current.submitStrikeKey({
        apiKey: KEY,
        label: "Strike live",
        optIn: true,
      });
    });

    const caches = JSON.stringify({
      queries: queryClient.getQueryCache().getAll(),
      mutations: queryClient.getMutationCache().getAll(),
    });

    expect(caches).not.toContain(KEY);
  });

  it("issues no network request when the key is stored or read", async () => {
    const fetchSpy = vi.spyOn(globalThis, "fetch");
    const { result } = renderIntake();

    await act(async () => {
      const submission = await result.current.submitStrikeKey({
        apiKey: KEY,
        label: "Strike live",
        optIn: true,
      });

      if (submission.ok) {
        await readStrikeKey(submission.source.id);
      }
    });

    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("does not add a source when strike rejects the key", async () => {
    const { result } = renderIntake();

    await act(async () => {
      const submission = await result.current.submitStrikeKey({
        apiKey: "nope",
        label: "Bad key",
        optIn: false,
      });

      expect(submission.ok).toBe(false);
    });

    expect(await labels()).not.toContain("Bad key");
  });

  it("imports csv exports and adds one source", async () => {
    const { result } = renderIntake();

    await act(async () => {
      const submission = await result.current.submitStrikeCsv({
        files: [
          new File([STRIKE_CSV_STATEMENT], "a.csv", { type: "text/csv" }),
        ],
        label: "Strike export",
      });

      expect(submission.reports).toHaveLength(1);
      expect(submission.reports[0]?.imported).toBe(5);
    });

    expect(await labels()).toContain("Strike export");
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

    expect(await labels()).not.toContain("Ledger cold");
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

    expect(await labels()).toContain("Ledger");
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

    expect(await labels()).not.toContain("Old wallet");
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

    expect(await labels()).toContain("Ledger cold");
  });

  it("never puts the wallet descriptor into the query or mutation cache", async () => {
    const { queryClient, result } = renderIntake();

    await act(async () => {
      const submission = await result.current.submitWalletDescriptor({
        descriptor: DEMO_WALLET_DESCRIPTOR,
        label: "Ledger cold",
        accountType: "nativeSegwit",
        confirmedPrefix: false,
        onProgress: () => {},
      });

      expect(submission.ok).toBe(true);
    });

    const caches = JSON.stringify({
      queries: queryClient.getQueryCache().getAll(),
      mutations: queryClient.getMutationCache().getAll(),
    });

    expect(caches).not.toContain(DEMO_WALLET_DESCRIPTOR);
  });
});
