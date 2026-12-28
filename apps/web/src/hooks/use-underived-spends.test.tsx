import type { ChainStateUtxo, Source } from "@satbasis/core";
import { renderHook, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createQueryWrapper } from "../test/query-wrapper";
import { useUnderivedSpends } from "./use-underived-spends";

const FLOOR_TXID = "floor";

const listUtxosMock = vi.hoisted(() => vi.fn());
const listSourcesMock = vi.hoisted(() => vi.fn());

vi.mock("@/lib/db", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/db")>()),
  listUtxos: listUtxosMock,
}));

vi.mock("@/lib/sources-store", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/sources-store")>()),
  listSources: listSourcesMock,
}));

const wallet = (id: string): Source => ({
  id,
  createdAt: 1,
  updatedAt: 1,
  kind: "wallet",
  label: "Cold wallet",
  status: "active",
  lastSyncedAt: null,
  lastError: null,
});

const row = (overrides: Partial<ChainStateUtxo>): ChainStateUtxo => ({
  id: "row",
  walletId: "wallet_a",
  addressId: "wallet_a:0:0",
  txid: "tx1",
  vout: 0,
  valueSats: 100_000,
  blockHeight: 800_000,
  blockTime: 1_700_000_000_000,
  linkedEventId: null,
  spentByTxid: null,
  spentBlockHeight: null,
  spentBlockTime: null,
  spentFeeSats: null,
  ...overrides,
});

const flooredRows = (walletId: string, ownSats: number): ChainStateUtxo[] => [
  row({
    id: `${walletId}:spent`,
    walletId,
    spentByTxid: FLOOR_TXID,
    spentBlockHeight: 800_010,
    spentBlockTime: 1_700_000_060_000,
    spentFeeSats: 500,
  }),
  row({
    id: `${walletId}:own`,
    walletId,
    txid: FLOOR_TXID,
    vout: 0,
    valueSats: ownSats,
    blockHeight: 800_010,
    blockTime: 1_700_000_060_000,
  }),
];

beforeEach(() => {
  listUtxosMock.mockReset();
  listSourcesMock.mockReset();
  listSourcesMock.mockResolvedValue([wallet("wallet_a")]);
  listUtxosMock.mockResolvedValue([]);
});

describe("useUnderivedSpends", () => {
  it("keys the floored spend by its transaction and carries the two sums", async () => {
    listUtxosMock.mockResolvedValue(flooredRows("wallet_a", 104_500));

    const { result } = renderHook(() => useUnderivedSpends(), {
      wrapper: createQueryWrapper(),
    });

    await waitFor(() => {
      expect(result.current.get(FLOOR_TXID)).toEqual({
        txid: FLOOR_TXID,
        spentSats: 100_000,
        ownSats: 104_500,
      });
    });
  });

  it("counts one transaction once across two copies of its rows", async () => {
    listSourcesMock.mockResolvedValue([wallet("wallet_a"), wallet("wallet_b")]);
    listUtxosMock.mockImplementation((walletId: string) =>
      Promise.resolve(flooredRows(walletId, 104_500)),
    );

    const { result } = renderHook(() => useUnderivedSpends(), {
      wrapper: createQueryWrapper(),
    });

    await waitFor(() => {
      expect(result.current.size).toBe(1);
    });
    expect(result.current.get(FLOOR_TXID)?.ownSats).toBe(104_500);
  });

  it("reads no residue when the store has no wallet", async () => {
    listSourcesMock.mockResolvedValue([]);

    const { result } = renderHook(() => useUnderivedSpends(), {
      wrapper: createQueryWrapper(),
    });

    await waitFor(() => {
      expect(result.current.size).toBe(0);
    });
    expect(listUtxosMock).not.toHaveBeenCalled();
  });
});
