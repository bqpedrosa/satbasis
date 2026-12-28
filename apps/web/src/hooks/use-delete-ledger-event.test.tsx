import type { LedgerEvent } from "@satbasis/core";
import { makeDemoLedgerEvents, makeDemoSources } from "@satbasis/core/fixtures";
import { act, renderHook, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { clearLocalData } from "@/lib";
import { createBackup, restoreBackup } from "@/lib/backup";
import {
  clearSources,
  ledgerRepository,
  listDeletedEvents,
  listEvents,
  upsertEvents,
  upsertSources,
} from "@/lib/db";
import { db } from "@/lib/db/client";
import { createQueryClient, createQueryWrapper } from "../test/query-wrapper";
import { storedRow } from "../test/stored-event";
import { useDeleteLedgerEvent } from "./use-delete-ledger-event";

afterEach(async () => {
  await clearSources();
  await ledgerRepository.clear();
});

describe("useDeleteLedgerEvent", () => {
  it("deletes the stored event, captures its row and invalidates the ledger key", async () => {
    await upsertEvents(makeDemoLedgerEvents());
    const before = await storedRow("evt_buy_1");

    const queryClient = createQueryClient();
    const invalidate = vi.spyOn(queryClient, "invalidateQueries");
    const { result } = renderHook(() => useDeleteLedgerEvent(), {
      wrapper: createQueryWrapper(queryClient),
    });

    let captured: LedgerEvent | null | undefined;

    await act(async () => {
      captured = await result.current.deleteMutation.mutateAsync({
        id: "evt_buy_1",
      });
    });

    expect(captured).toEqual(before);
    expect(result.current.deletedEvent).toEqual(before);
    expect((await listEvents()).some((event) => event.id === "evt_buy_1")).toBe(
      false,
    );
    expect(invalidate).toHaveBeenCalledWith({ queryKey: ["ledger"] });
  });

  it("invalidates nothing and writes nothing when the event is not stored", async () => {
    await upsertEvents(makeDemoLedgerEvents());
    const before = await listEvents();

    const queryClient = createQueryClient();
    const invalidate = vi.spyOn(queryClient, "invalidateQueries");
    const { result } = renderHook(() => useDeleteLedgerEvent(), {
      wrapper: createQueryWrapper(queryClient),
    });

    let captured: LedgerEvent | null | undefined;

    await act(async () => {
      captured = await result.current.deleteMutation.mutateAsync({
        id: "evt_missing",
      });
    });

    expect(captured).toBeNull();
    expect(result.current.deletedEvent).toBeNull();
    expect(await listEvents()).toEqual(before);
    expect(invalidate).not.toHaveBeenCalled();
  });

  it("a second deletion replaces what undo brings back", async () => {
    await upsertSources(makeDemoSources());
    await upsertEvents(makeDemoLedgerEvents());
    const second = await storedRow("evt_buy_2");

    const queryClient = createQueryClient();
    const { result } = renderHook(() => useDeleteLedgerEvent(), {
      wrapper: createQueryWrapper(queryClient),
    });

    await act(async () => {
      await result.current.deleteMutation.mutateAsync({ id: "evt_buy_1" });
    });
    await act(async () => {
      await result.current.deleteMutation.mutateAsync({ id: "evt_buy_2" });
    });

    expect(result.current.deletedEvent).toEqual(second);

    act(() => result.current.handleUndo());

    await waitFor(() => expect(result.current.deletedEvent).toBeNull());
    expect(await storedRow("evt_buy_2")).toEqual(second);
    expect((await listEvents()).some((event) => event.id === "evt_buy_1")).toBe(
      false,
    );
  });

  it("a landed undo brings the row back and invalidates the ledger key", async () => {
    await upsertSources(makeDemoSources());
    await upsertEvents(makeDemoLedgerEvents());
    const before = await storedRow("evt_buy_1");

    const queryClient = createQueryClient();
    const invalidate = vi.spyOn(queryClient, "invalidateQueries");
    const { result } = renderHook(() => useDeleteLedgerEvent(), {
      wrapper: createQueryWrapper(queryClient),
    });

    await act(async () => {
      await result.current.deleteMutation.mutateAsync({ id: "evt_buy_1" });
    });
    invalidate.mockClear();

    act(() => result.current.handleUndo());

    await waitFor(() => expect(result.current.deletedEvent).toBeNull());
    expect(await storedRow("evt_buy_1")).toEqual(before);
    expect(invalidate).toHaveBeenCalledWith({ queryKey: ["ledger"] });
    expect(result.current.undoRefused).toBe(false);
  });

  it("a cleared local store ends the undo window", async () => {
    await upsertSources(makeDemoSources());
    await upsertEvents(makeDemoLedgerEvents());

    const queryClient = createQueryClient();
    const invalidate = vi.spyOn(queryClient, "invalidateQueries");
    const { result } = renderHook(() => useDeleteLedgerEvent(), {
      wrapper: createQueryWrapper(queryClient),
    });

    await act(async () => {
      await result.current.deleteMutation.mutateAsync({ id: "evt_buy_1" });
    });
    expect(result.current.deletedEvent?.id).toBe("evt_buy_1");
    invalidate.mockClear();

    await act(async () => {
      await clearLocalData();
    });

    expect(result.current.deletedEvent).toBeNull();
    expect(result.current.undoRefused).toBe(false);

    act(() => result.current.handleUndo());

    expect(result.current.undoRefused).toBe(false);
    expect((await listEvents()).some((event) => event.id === "evt_buy_1")).toBe(
      false,
    );
    expect((await listDeletedEvents()).map((mark) => mark.id)).toContain(
      "evt_buy_1",
    );
    expect(invalidate).not.toHaveBeenCalledWith({ queryKey: ["ledger"] });
  });

  it("C8 — a landed restore ends the undo window and its later undo is a no-op", async () => {
    const passphrase = "restore-passphrase";
    const fileTombstone = {
      id: "evt_file_gone",
      deletedAt: 1_700_000_000_000,
    };

    await ledgerRepository.clear();
    await upsertSources(makeDemoSources());
    await upsertEvents(
      makeDemoLedgerEvents().filter((event) => event.id !== "evt_buy_1"),
    );
    await db["deleted-events"].put(fileTombstone);
    const { bytes } = await createBackup(passphrase, { iterations: 1_000 });

    await ledgerRepository.clear();
    await upsertSources(makeDemoSources());
    await upsertEvents(makeDemoLedgerEvents());

    const queryClient = createQueryClient();
    const invalidate = vi.spyOn(queryClient, "invalidateQueries");
    const { result } = renderHook(() => useDeleteLedgerEvent(), {
      wrapper: createQueryWrapper(queryClient),
    });

    await act(async () => {
      await result.current.deleteMutation.mutateAsync({ id: "evt_buy_1" });
    });
    expect(result.current.deletedEvent?.id).toBe("evt_buy_1");
    invalidate.mockClear();

    await act(async () => {
      await restoreBackup(bytes, passphrase, {
        download: () => {},
        setPreferences: () => {},
      });
    });

    expect(result.current.deletedEvent).toBeNull();
    expect(result.current.undoRefused).toBe(false);

    act(() => result.current.handleUndo());
    await Promise.resolve();

    expect(invalidate).not.toHaveBeenCalled();
    expect((await listEvents()).some((event) => event.id === "evt_buy_1")).toBe(
      false,
    );
    expect(await listDeletedEvents()).toEqual([fileTombstone]);
    expect(await db["deleted-events"].get("evt_buy_1")).toBeUndefined();
  });

  it("C9 — a restore that fails before its swap leaves the undo window open", async () => {
    await upsertSources(makeDemoSources());
    await upsertEvents(makeDemoLedgerEvents());
    const before = await storedRow("evt_buy_1");
    const queryClient = createQueryClient();
    const invalidate = vi.spyOn(queryClient, "invalidateQueries");
    const { result } = renderHook(() => useDeleteLedgerEvent(), {
      wrapper: createQueryWrapper(queryClient),
    });

    await act(async () => {
      await result.current.deleteMutation.mutateAsync({ id: "evt_buy_1" });
    });

    await expect(
      restoreBackup(new Uint8Array([0, 0, 0, 10, 1, 2]), "passphrase", {
        download: () => {},
      }),
    ).rejects.toThrow();

    expect(result.current.deletedEvent?.id).toBe("evt_buy_1");
    expect(result.current.undoRefused).toBe(false);
    invalidate.mockClear();

    act(() => result.current.handleUndo());

    await waitFor(() => expect(result.current.deletedEvent).toBeNull());
    expect(await storedRow("evt_buy_1")).toEqual(before);
    expect(await listDeletedEvents()).toEqual([]);
    expect(invalidate).toHaveBeenCalledWith({ queryKey: ["ledger"] });
  });

  it("C9 — a committed swap with a throwing setPreferences still ends the undo window", async () => {
    const passphrase = "restore-passphrase";
    await upsertSources(makeDemoSources());
    await upsertEvents(makeDemoLedgerEvents());
    const { bytes } = await createBackup(passphrase, { iterations: 1_000 });
    const queryClient = createQueryClient();
    const { result } = renderHook(() => useDeleteLedgerEvent(), {
      wrapper: createQueryWrapper(queryClient),
    });

    await act(async () => {
      await result.current.deleteMutation.mutateAsync({ id: "evt_buy_1" });
    });
    expect(result.current.deletedEvent?.id).toBe("evt_buy_1");

    await act(async () => {
      await expect(
        restoreBackup(bytes, passphrase, {
          download: () => {},
          setPreferences: () => {
            throw new Error("localStorage is full");
          },
        }),
      ).resolves.toBeUndefined();
    });

    expect(result.current.deletedEvent).toBeNull();
    expect(result.current.undoRefused).toBe(false);
  });

  it("a source-gone refusal on undo invalidates nothing and keeps the row deleted", async () => {
    await upsertSources(makeDemoSources());
    await upsertEvents(makeDemoLedgerEvents());

    const queryClient = createQueryClient();
    const invalidate = vi.spyOn(queryClient, "invalidateQueries");
    const { result } = renderHook(() => useDeleteLedgerEvent(), {
      wrapper: createQueryWrapper(queryClient),
    });

    await act(async () => {
      await result.current.deleteMutation.mutateAsync({ id: "evt_buy_1" });
    });
    await clearSources();
    invalidate.mockClear();

    act(() => result.current.handleUndo());

    await waitFor(() => expect(result.current.undoRefused).toBe(true));
    expect(result.current.deletedEvent?.id).toBe("evt_buy_1");
    expect((await listEvents()).some((event) => event.id === "evt_buy_1")).toBe(
      false,
    );
    expect(invalidate).not.toHaveBeenCalled();
  });
});
