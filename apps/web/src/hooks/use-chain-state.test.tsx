import type { ChainStateUtxo } from "@satbasis/core";
import { renderHook, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createQueryWrapper } from "../test/query-wrapper";
import { useChainState } from "./use-chain-state";

const listUtxosMock = vi.hoisted(() => vi.fn());

vi.mock("@/lib/db", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/db")>()),
  listUtxos: listUtxosMock,
}));

const row = (walletId: string, valueSats: number): ChainStateUtxo => ({
  id: `${walletId}:row`,
  walletId,
  addressId: `${walletId}:0:0`,
  txid: "row",
  vout: 0,
  valueSats,
  blockHeight: 800_000,
  blockTime: 1_700_000_000_000,
  linkedEventId: null,
  spentByTxid: null,
  spentBlockHeight: null,
  spentBlockTime: null,
  spentFeeSats: null,
});

beforeEach(() => {
  listUtxosMock.mockReset();
  listUtxosMock.mockResolvedValue([]);
});

describe("useChainState", () => {
  it("reads one collection over the wallets it is given", async () => {
    listUtxosMock.mockImplementation((walletId: string) =>
      Promise.resolve([
        row(walletId, walletId === "wallet_a" ? 120_000 : 5_000),
      ]),
    );

    const { result } = renderHook(
      () => useChainState(["wallet_a", "wallet_b"]),
      { wrapper: createQueryWrapper() },
    );

    await waitFor(() => {
      expect(result.current.data).toHaveLength(2);
    });
    expect(listUtxosMock.mock.calls.map((call) => call[0])).toEqual([
      "wallet_a",
      "wallet_b",
    ]);
  });

  it("resolves to an empty collection for a store with no wallet", async () => {
    const { result } = renderHook(() => useChainState([]), {
      wrapper: createQueryWrapper(),
    });

    await waitFor(() => {
      expect(result.current.data).toEqual([]);
    });
    expect(listUtxosMock).not.toHaveBeenCalled();
  });

  it("reads nothing while the wallet ids are unknown", () => {
    const { result } = renderHook(() => useChainState(undefined), {
      wrapper: createQueryWrapper(),
    });

    expect(result.current.data).toBeUndefined();
    expect(result.current.isPending).toBe(true);
    expect(listUtxosMock).not.toHaveBeenCalled();
  });
});
