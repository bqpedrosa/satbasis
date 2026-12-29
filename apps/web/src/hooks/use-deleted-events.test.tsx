import { makeDemoLedgerEvents, makeDemoSources } from "@satbasis/core/fixtures";
import { act, renderHook, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it } from "vitest";
import { clearLocalData, QUERY_KEYS, registerLocalDataClearer } from "@/lib";
import { createBackup, restoreBackup } from "@/lib/backup";
import {
  clearSources,
  deleteStoredLedgerEvent,
  ledgerRepository,
  listDeletedEvents,
  restoreStoredLedgerEvent,
  upsertEvents,
  upsertSources,
} from "@/lib/db";
import { db } from "@/lib/db/client";
import { createQueryClient, createQueryWrapper } from "../test/query-wrapper";
import { useDeletedEvents } from "./use-deleted-events";

beforeEach(async () => {
  await clearSources();
  await ledgerRepository.clear();
});

describe("useDeletedEvents", () => {
  it("adds a row on a landed delete and removes it on a landed undo", async () => {
    await upsertSources(makeDemoSources());
    await upsertEvents(makeDemoLedgerEvents());
    const queryClient = createQueryClient();
    const { result } = renderHook(() => useDeletedEvents(), {
      wrapper: createQueryWrapper(queryClient),
    });

    await waitFor(() => expect(result.current.data).toEqual([]));

    const captured = await deleteStoredLedgerEvent("evt_buy_1");

    if (captured === null) {
      throw new Error("the seeded entry must be captured on delete");
    }

    await queryClient.invalidateQueries({ queryKey: QUERY_KEYS.ledger.all });

    await waitFor(() =>
      expect(result.current.data).toEqual([
        {
          id: "evt_buy_1",
          deletedAt: expect.any(Number),
          occurredAt: captured.occurredAt,
          type: "acquisition",
          sats: 116_300,
          sourceLabel: "Strike",
          description: "Via an on-chain transaction",
        },
      ]),
    );

    expect(await restoreStoredLedgerEvent(captured)).toEqual(captured);
    await queryClient.invalidateQueries({ queryKey: QUERY_KEYS.ledger.all });

    await waitFor(() => expect(result.current.data).toEqual([]));
  });

  it("empties the list after a delete-all clears the store and query cache", async () => {
    await upsertSources(makeDemoSources());
    await upsertEvents(makeDemoLedgerEvents());
    await deleteStoredLedgerEvent("evt_buy_1");
    const unregister = registerLocalDataClearer(
      "ledger",
      ledgerRepository.clear,
    );
    const queryClient = createQueryClient();
    const { result } = renderHook(() => useDeletedEvents(), {
      wrapper: createQueryWrapper(queryClient),
    });

    await waitFor(() => expect(result.current.data).toHaveLength(1));

    await act(async () => {
      await clearLocalData();
      queryClient.clear();
    });
    unregister();

    await waitFor(() => expect(result.current.data).toEqual([]));
  });

  it("replaces the list with the restored file's tombstones, legacy rows included", async () => {
    const tombstones = [
      {
        id: "evt_legacy_gone",
        deletedAt: 1_700_000_000_000,
      },
      {
        id: "evt_gone_with_provenance",
        deletedAt: 1_700_000_001_000,
        occurredAt: 1_699_000_000_000,
        type: "disposal" as const,
        sats: 90_000,
        sourceLabel: "Strike",
        description: "Sold bitcoin",
      },
    ];
    await upsertSources(makeDemoSources());
    await upsertEvents(makeDemoLedgerEvents());
    await db["deleted-events"].bulkPut(tombstones);
    const { bytes } = await createBackup("restore-passphrase", {
      iterations: 1_000,
    });
    const queryClient = createQueryClient();
    const { result } = renderHook(() => useDeletedEvents(), {
      wrapper: createQueryWrapper(queryClient),
    });

    await waitFor(() => expect(result.current.data).toHaveLength(2));

    await ledgerRepository.clear();
    await restoreBackup(bytes, "restore-passphrase", {
      download: () => {},
      setPreferences: () => {},
    });
    queryClient.clear();

    const byId = (a: { id: string }, b: { id: string }) =>
      a.id.localeCompare(b.id);

    await waitFor(() =>
      expect([...(result.current.data ?? [])].sort(byId)).toEqual(
        [...tombstones].sort(byId),
      ),
    );
    expect(await listDeletedEvents()).toEqual(
      expect.arrayContaining(tombstones),
    );
  });
});
