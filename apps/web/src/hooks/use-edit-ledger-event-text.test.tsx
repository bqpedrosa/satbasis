import { makeDemoLedgerEvents } from "@satbasis/core/fixtures";
import { act, renderHook } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ledgerRepository, listEvents } from "@/lib/db";
import { createQueryClient, createQueryWrapper } from "../test/query-wrapper";
import { useEditLedgerEventText } from "./use-edit-ledger-event-text";

const { noteStorageWrite } = vi.hoisted(() => ({
  noteStorageWrite: vi.fn(() => Promise.resolve()),
}));

vi.mock("@/lib", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib")>();

  return { ...actual, noteStorageWrite };
});

afterEach(async () => {
  noteStorageWrite.mockClear();
  await ledgerRepository.clear();
});

describe("useEditLedgerEventText", () => {
  it("writes both fields and invalidates the ledger key alone", async () => {
    await ledgerRepository.upsertEvents(makeDemoLedgerEvents());

    const queryClient = createQueryClient();
    const invalidate = vi.spyOn(queryClient, "invalidateQueries");
    const { result } = renderHook(() => useEditLedgerEventText(), {
      wrapper: createQueryWrapper(queryClient),
    });

    await act(async () => {
      await result.current.mutateAsync({
        id: "evt_buy_1",
        note: "rent",
        counterparty: "Ana",
      });
    });

    const stored = (await listEvents()).find(
      (event) => event.id === "evt_buy_1",
    );

    expect(stored?.note).toBe("rent");
    expect(stored?.counterparty).toBe("Ana");
    expect(invalidate.mock.calls).toEqual([[{ queryKey: ["ledger"] }]]);
    expect(noteStorageWrite).toHaveBeenCalledTimes(1);
  });

  it("invalidates nothing when the event is not stored", async () => {
    await ledgerRepository.upsertEvents(makeDemoLedgerEvents());
    const before = await listEvents();

    const queryClient = createQueryClient();
    const invalidate = vi.spyOn(queryClient, "invalidateQueries");
    const { result } = renderHook(() => useEditLedgerEventText(), {
      wrapper: createQueryWrapper(queryClient),
    });

    await act(async () => {
      await result.current.mutateAsync({
        id: "evt_missing",
        note: "rent",
        counterparty: "Ana",
      });
    });

    expect(await listEvents()).toEqual(before);
    expect(invalidate.mock.calls).toEqual([]);
    expect(noteStorageWrite).not.toHaveBeenCalled();
  });

  it("invalidates nothing when the save changed nothing", async () => {
    await ledgerRepository.upsertEvents(makeDemoLedgerEvents());
    const before = await listEvents();

    const queryClient = createQueryClient();
    const invalidate = vi.spyOn(queryClient, "invalidateQueries");
    const { result } = renderHook(() => useEditLedgerEventText(), {
      wrapper: createQueryWrapper(queryClient),
    });

    const stored = (await listEvents()).find(
      (event) => event.id === "evt_buy_1",
    );

    await act(async () => {
      await result.current.mutateAsync({
        id: "evt_buy_1",
        note: stored?.note ?? null,
        counterparty: stored?.counterparty ?? null,
      });
    });

    expect(await listEvents()).toEqual(before);
    expect(invalidate.mock.calls).toEqual([]);
    expect(noteStorageWrite).not.toHaveBeenCalled();
  });
});
