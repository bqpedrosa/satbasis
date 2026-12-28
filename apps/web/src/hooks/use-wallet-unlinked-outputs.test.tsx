import type { ChainStateUtxo } from "@satbasis/core";
import { QueryClient } from "@tanstack/react-query";
import { renderHook, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it } from "vitest";
import { QUERY_KEYS } from "@/lib";
import {
  clearSources,
  deleteStoredLedgerEvent,
  upsertEvents,
  upsertSources,
} from "@/lib/db";
import {
  makeSource,
  makeUnknownBasisAcquisitionEvent,
} from "../test/backup-fixtures";
import { createQueryWrapper } from "../test/query-wrapper";
import { makeUtxo, seedWallet } from "../test/wallet-fixtures";
import { useWalletUnlinkedOutputs } from "./use-wallet-unlinked-outputs";

const WALLET = "src_cold";
const LABEL = "Cold storage";
const SOURCE = makeSource({ id: WALLET, label: LABEL });

const receipt = (id: string) =>
  makeUnknownBasisAcquisitionEvent({
    id,
    sats: 12_000,
    sourceId: WALLET,
    sourceLabel: LABEL,
    externalId: "tx1:0",
    txid: "tx1",
  });

const seedWalletSource = async (
  rows: readonly ChainStateUtxo[],
): Promise<void> => {
  await upsertSources([SOURCE]);
  await seedWallet(WALLET, rows);
};

beforeEach(async () => {
  await clearSources();
});

describe("useWalletUnlinkedOutputs", () => {
  it("reports the wallet's undecided output under its current label", async () => {
    await seedWalletSource([makeUtxo(WALLET, "tx1", 0, { valueSats: 12_000 })]);

    const { result } = renderHook(() => useWalletUnlinkedOutputs(), {
      wrapper: createQueryWrapper(),
    });

    await waitFor(() => {
      expect(result.current.data).toEqual([
        { sourceId: WALLET, label: LABEL, count: 1, sats: 12_000 },
      ]);
    });
  });

  it("reports nothing for a wallet whose only output the producer linked", async () => {
    await seedWalletSource([
      makeUtxo(WALLET, "tx1", 0, {
        linkedEventId: "evt_linked",
      }),
    ]);
    await upsertEvents([receipt("evt_linked")]);

    const { result } = renderHook(() => useWalletUnlinkedOutputs(), {
      wrapper: createQueryWrapper(),
    });

    await waitFor(() => {
      expect(result.current.data).toEqual([]);
    });
  });

  it("re-reads the tombstones a delete writes when the ledger is invalidated", async () => {
    await seedWalletSource([
      makeUtxo(WALLET, "tx1", 0, {
        linkedEventId: "evt_linked",
      }),
    ]);
    await upsertEvents([receipt("evt_linked")]);
    const queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });
    const { result } = renderHook(() => useWalletUnlinkedOutputs(), {
      wrapper: createQueryWrapper(queryClient),
    });

    await waitFor(() => {
      expect(result.current.data).toEqual([]);
    });
    expect(
      queryClient.getQueryState(QUERY_KEYS.ledger.deletedEvents)?.data,
    ).toEqual([]);

    await deleteStoredLedgerEvent("evt_linked");
    await queryClient.invalidateQueries({ queryKey: QUERY_KEYS.ledger.all });

    await waitFor(() => {
      expect(
        queryClient.getQueryState(QUERY_KEYS.ledger.deletedEvents)?.data,
      ).toEqual(["evt_linked"]);
    });
    expect(result.current.data).toEqual([]);
  });
});
