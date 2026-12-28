import type { Source, WalletScan } from "@satbasis/core";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, renderHook, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { QUERY_KEYS } from "@/lib";
import type { WalletScanRunResult } from "@/lib/wallet-scan-run";
import { useWalletScan } from "./use-wallet-scan";

const runMock = vi.hoisted(() => vi.fn());

vi.mock("@/lib/wallet-scan-run", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/wallet-scan-run")>();

  return { ...actual, runWalletScan: runMock };
});

const delay = (ms: number): Promise<void> =>
  new Promise((resolve) => {
    setTimeout(resolve, ms);
  });

const SCANNING: WalletScan = {
  status: "scanning",
  utxoCount: 0,
  chains: {
    external: {
      gapLimit: 100,
      scannedAddresses: 7,
      usedAddresses: 1,
      boundaryState: null,
    },
    internal: {
      gapLimit: 100,
      scannedAddresses: 3,
      usedAddresses: 0,
      boundaryState: null,
    },
  },
};

const SOURCE: Source = {
  id: "src_cold",
  kind: "wallet",
  label: "Cold storage",
  status: "active",
  lastSyncedAt: 2_000,
  lastError: null,
  createdAt: 500,
  updatedAt: 2_000,
};

const COMPLETE: WalletScan = {
  ...SCANNING,
  status: "complete",
  utxoCount: 2,
  chains: {
    external: {
      gapLimit: 100,
      scannedAddresses: 40,
      usedAddresses: 2,
      boundaryState: "complete",
    },
    internal: {
      gapLimit: 100,
      scannedAddresses: 20,
      usedAddresses: 0,
      boundaryState: "complete",
    },
  },
};

const resultFor = (extend: boolean): WalletScanRunResult => ({
  ok: true,
  scan: COMPLETE,
  receipts: 0,
  source: SOURCE,
  extension: extend
    ? {
        chains: {
          external: {
            chain: 0,
            boundaryState: "complete",
            scannedAddresses: 20,
            usedAddresses: 0,
            walkedTo: 40,
            previousHighestIndex: 19,
            usedBeyondPrevious: true,
            observedBeyond: false,
          },
          internal: {
            chain: 1,
            boundaryState: "complete",
            scannedAddresses: 20,
            usedAddresses: 0,
            walkedTo: 40,
            previousHighestIndex: 19,
            usedBeyondPrevious: false,
            observedBeyond: false,
          },
        },
        addresses: 60,
        outputs: 2,
        receipts: 0,
      }
    : null,
});

const makeWrapper = () => {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });

  return {
    queryClient,
    wrapper: ({ children }: { children: ReactNode }) => (
      <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
    ),
  };
};

beforeEach(() => {
  runMock.mockReset();
  runMock.mockImplementation(async (options: { extend: boolean }) => {
    await delay(10);

    return resultFor(options.extend);
  });
});

describe("useWalletScan", () => {
  it("starts no scan when it is mounted", async () => {
    const { wrapper } = makeWrapper();
    renderHook(() => useWalletScan(), { wrapper });

    await delay(20);

    expect(runMock).not.toHaveBeenCalled();
  });

  it("scans the source it is told to, extending only when asked", async () => {
    const { wrapper } = makeWrapper();
    const { result } = renderHook(() => useWalletScan(), { wrapper });

    act(() => {
      result.current.scan({ sourceId: "src_cold", extend: true });
    });

    await waitFor(() => {
      expect(result.current.result("src_cold")).not.toBeNull();
    });

    expect(runMock).toHaveBeenCalledWith(
      expect.objectContaining({
        walletId: "src_cold",
        extend: true,
        onProgress: expect.any(Function),
      }),
    );
    expect(runMock.mock.calls[0]?.[0]).not.toHaveProperty("descriptor");
  });

  it("keeps the descriptor out of the mutation variables", async () => {
    const { queryClient, wrapper } = makeWrapper();
    const { result } = renderHook(() => useWalletScan(), { wrapper });

    act(() => {
      result.current.scan({ sourceId: "src_cold", extend: false });
    });

    await waitFor(() => {
      expect(result.current.result("src_cold")).not.toBeNull();
    });

    const variables = queryClient
      .getMutationCache()
      .getAll()
      .map((mutation) => mutation.state.variables);

    expect(variables).toEqual([{ sourceId: "src_cold", extend: false }]);
  });

  it("reports syncing and progress only for the source being scanned", async () => {
    runMock.mockImplementation(
      async (options: { onProgress?: (scan: WalletScan) => void }) => {
        options.onProgress?.(SCANNING);
        await delay(250);

        return resultFor(false);
      },
    );
    const { wrapper } = makeWrapper();
    const { result } = renderHook(() => useWalletScan(), { wrapper });

    act(() => {
      result.current.scan({ sourceId: "src_cold", extend: false });
    });

    await waitFor(() => {
      expect(result.current.progress("src_cold")).toEqual(SCANNING);
    });
    expect(result.current.isScanning("src_cold")).toBe(true);
    expect(result.current.isScanning("src_other")).toBe(false);

    await waitFor(() => {
      expect(result.current.isScanning("src_cold")).toBe(false);
    });
    expect(result.current.progress("src_cold")).toBeNull();
  });

  it("keeps each source's last result", async () => {
    const { wrapper } = makeWrapper();
    const { result } = renderHook(() => useWalletScan(), { wrapper });

    act(() => {
      result.current.scan({ sourceId: "src_cold", extend: true });
    });
    await waitFor(() => {
      expect(result.current.result("src_cold")).not.toBeNull();
    });

    act(() => {
      result.current.scan({ sourceId: "src_passport", extend: false });
    });
    await waitFor(() => {
      expect(result.current.result("src_passport")).not.toBeNull();
    });

    expect(result.current.result("src_cold")?.ok).toBe(true);
    expect(result.current.result("src_passport")?.ok).toBe(true);
  });

  it("invalidates the wallet row and its chain state once the scan settles", async () => {
    const { queryClient, wrapper } = makeWrapper();
    const invalidate = vi.spyOn(queryClient, "invalidateQueries");
    const { result } = renderHook(() => useWalletScan(), { wrapper });

    act(() => {
      result.current.scan({ sourceId: "src_cold", extend: false });
    });

    await waitFor(() => {
      expect(invalidate).toHaveBeenCalledWith({
        queryKey: QUERY_KEYS.wallets.all,
      });
    });
    expect(invalidate).toHaveBeenCalledWith({
      queryKey: QUERY_KEYS.ledger.all,
    });
    expect(invalidate).toHaveBeenCalledWith({
      queryKey: QUERY_KEYS.sources.all,
    });
  });
});
