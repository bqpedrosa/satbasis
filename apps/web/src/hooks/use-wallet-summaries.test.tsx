import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { renderHook, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { WalletSummary } from "@/lib";
import { useWalletSummaries } from "./use-wallet-summaries";

const readMock = vi.hoisted(() => vi.fn());

vi.mock("@/lib/wallet-summary-store", async (importOriginal) => {
  const actual =
    await importOriginal<typeof import("@/lib/wallet-summary-store")>();

  return { ...actual, readWalletSummaries: readMock };
});

const SUMMARY: WalletSummary = {
  addresses: 40,
  outputs: 2,
  sats: 135_000,
  offersExtension: true,
  chains: {
    external: {
      addresses: 20,
      outputs: 2,
      sats: 135_000,
      walkedTo: 19,
      boundaryState: "limitReachedBoundaryUsed",
      gapProven: false,
      coveredAt: null,
    },
    internal: {
      addresses: 20,
      outputs: 0,
      sats: 0,
      walkedTo: 19,
      boundaryState: "complete",
      gapProven: true,
      coveredAt: null,
    },
  },
};

const makeWrapper = () => {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });

  return ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
  );
};

beforeEach(() => {
  readMock.mockReset();
  readMock.mockResolvedValue({});
});

describe("useWalletSummaries", () => {
  it("reads the summaries for the wallets it is given", async () => {
    readMock.mockResolvedValue({ src_cold: SUMMARY });
    const { result } = renderHook(() => useWalletSummaries(["src_cold"]), {
      wrapper: makeWrapper(),
    });

    await waitFor(() => {
      expect(result.current.data).toEqual({ src_cold: SUMMARY });
    });
    expect(readMock).toHaveBeenCalledWith(["src_cold"]);
  });

  it("answers with an empty map when there is no wallet to describe", async () => {
    const { result } = renderHook(() => useWalletSummaries([]), {
      wrapper: makeWrapper(),
    });

    await waitFor(() => {
      expect(result.current.data).toEqual({});
    });
    expect(readMock).toHaveBeenCalledWith([]);
  });
});
