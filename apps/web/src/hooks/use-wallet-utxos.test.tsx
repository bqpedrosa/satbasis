import { QueryClient } from "@tanstack/react-query";
import { renderHook, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it } from "vitest";
import { QUERY_KEYS } from "@/lib";
import {
  clearChainState,
  clearSources,
  recordAddresses,
  recordUtxos,
  upsertSources,
} from "@/lib/db";
import { makeSource } from "../test/backup-fixtures";
import { createQueryWrapper } from "../test/query-wrapper";
import { makeAddress, makeUtxo } from "../test/wallet-fixtures";
import { useWalletUtxos } from "./use-wallet-utxos";

const WALLET = "src_cold";
const OTHER_WALLET = "src_other";

const seedWallet = async (walletId: string, txid: string): Promise<void> => {
  await recordAddresses([makeAddress(walletId)]);
  await recordUtxos([makeUtxo(walletId, txid, 0, { valueSats: 40_000 })]);
};

beforeEach(async () => {
  await clearChainState();
  await clearSources();
});

describe("useWalletUtxos", () => {
  it("reads only the opened wallet's stored rows under the wallets key", async () => {
    await upsertSources([
      makeSource({ id: WALLET, kind: "wallet", label: "Cold" }),
      makeSource({ id: OTHER_WALLET, kind: "wallet", label: "Other" }),
    ]);
    await seedWallet(WALLET, "tx_opened");
    await seedWallet(OTHER_WALLET, "tx_other");

    const queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });
    const { result } = renderHook(() => useWalletUtxos(WALLET), {
      wrapper: createQueryWrapper(queryClient),
    });

    await waitFor(() => {
      expect(result.current.data).toEqual([
        {
          txid: "tx_opened",
          vout: 0,
          valueSats: 40_000,
          blockTime: 1_700_000_000_000,
          chain: 0,
          index: 0,
        },
      ]);
    });
    expect(
      queryClient.getQueryState(QUERY_KEYS.wallets.utxos(WALLET))?.status,
    ).toBe("success");
  });
});
