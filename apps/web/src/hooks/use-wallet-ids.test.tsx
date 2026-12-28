import type { Source } from "@satbasis/core";
import { renderHook, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createQueryWrapper } from "../test/query-wrapper";
import { useWalletIds } from "./use-wallet-ids";

const listSourcesMock = vi.hoisted(() => vi.fn());

vi.mock("@/lib/sources-store", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/sources-store")>()),
  listSources: listSourcesMock,
}));

const source = (id: string, kind: Source["kind"]): Source => ({
  id,
  createdAt: 1,
  updatedAt: 1,
  kind,
  label: id,
  status: "active",
  lastSyncedAt: null,
  lastError: null,
});

beforeEach(() => {
  listSourcesMock.mockReset();
  listSourcesMock.mockResolvedValue([]);
});

describe("useWalletIds", () => {
  it("names the wallet sources, sorted, and no other kind", async () => {
    listSourcesMock.mockResolvedValue([
      source("wallet_b", "wallet"),
      source("src_strike", "strike"),
      source("wallet_a", "wallet"),
    ]);

    const { result } = renderHook(() => useWalletIds(), {
      wrapper: createQueryWrapper(),
    });

    await waitFor(() => {
      expect(result.current).toEqual(["wallet_a", "wallet_b"]);
    });
  });

  it("resolves to no wallet for a store that holds only other kinds", async () => {
    listSourcesMock.mockResolvedValue([source("src_strike", "strike")]);

    const { result } = renderHook(() => useWalletIds(), {
      wrapper: createQueryWrapper(),
    });

    await waitFor(() => {
      expect(result.current).toEqual([]);
    });
  });

  it("is unknown while the store read is pending", () => {
    listSourcesMock.mockReturnValue(new Promise(() => undefined));

    const { result } = renderHook(() => useWalletIds(), {
      wrapper: createQueryWrapper(),
    });

    expect(listSourcesMock).toHaveBeenCalledTimes(1);
    expect(result.current).toBeUndefined();
  });
});
