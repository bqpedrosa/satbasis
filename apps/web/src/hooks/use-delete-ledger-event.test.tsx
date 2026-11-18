import { act, renderHook } from "@testing-library/react";
import { makeDemoLedgerEvents } from "@zk-sats/core/fixtures";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ledgerRepository, listEvents } from "@/lib/db";
import { createQueryClient, createQueryWrapper } from "../test/query-wrapper";
import { useDeleteLedgerEvent } from "./use-delete-ledger-event";

afterEach(async () => {
  await ledgerRepository.clear();
});

describe("useDeleteLedgerEvent", () => {
  it("deletes the stored event and invalidates the ledger key", async () => {
    await ledgerRepository.upsertEvents(makeDemoLedgerEvents());

    const queryClient = createQueryClient();
    const invalidate = vi.spyOn(queryClient, "invalidateQueries");
    const { result } = renderHook(() => useDeleteLedgerEvent(), {
      wrapper: createQueryWrapper(queryClient),
    });

    let deleted: boolean | undefined;

    await act(async () => {
      deleted = await result.current.mutateAsync({ id: "evt_buy_1" });
    });

    expect(deleted).toBe(true);
    expect((await listEvents()).some((event) => event.id === "evt_buy_1")).toBe(
      false,
    );
    expect(invalidate).toHaveBeenCalledWith({ queryKey: ["ledger"] });
    expect(invalidate).toHaveBeenCalledTimes(1);
  });

  it("invalidates nothing and writes nothing when the event is not stored", async () => {
    await ledgerRepository.upsertEvents(makeDemoLedgerEvents());
    const before = await listEvents();

    const queryClient = createQueryClient();
    const invalidate = vi.spyOn(queryClient, "invalidateQueries");
    const { result } = renderHook(() => useDeleteLedgerEvent(), {
      wrapper: createQueryWrapper(queryClient),
    });

    let deleted: boolean | undefined;

    await act(async () => {
      deleted = await result.current.mutateAsync({ id: "evt_missing" });
    });

    expect(deleted).toBe(false);
    expect(await listEvents()).toEqual(before);
    expect(invalidate).not.toHaveBeenCalled();
  });
});
