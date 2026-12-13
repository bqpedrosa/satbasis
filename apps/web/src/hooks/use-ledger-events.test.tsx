import { renderHook, waitFor } from "@testing-library/react";
import type { LedgerEventType } from "@zk-sats/core";
import { describe, expect, it } from "vitest";
import { createQueryWrapper } from "../test/query-wrapper";
import { useLedgerEvents } from "./use-ledger-events";

const ids = (result: ReturnType<typeof useLedgerEvents>): string[] =>
  result.data?.data.map((event) => event.id) ?? [];

describe("useLedgerEvents", () => {
  it("loads the first page from the local store, newest first", async () => {
    const { result } = renderHook(() => useLedgerEvents(), {
      wrapper: createQueryWrapper(),
    });

    await waitFor(() => {
      expect(result.current.isSuccess).toBe(true);
    });

    expect(result.current.data?.data).toHaveLength(20);
    expect(ids(result.current)[0]).toBe("evt_buy_1");
    expect(result.current.page).toBe(1);
    expect(result.current.total).toBe(30);
    expect(result.current.totalPages).toBe(2);
    expect(result.current.hasPreviousPage).toBe(false);
    expect(result.current.hasNextPage).toBe(true);
  });

  it("derives the page count from the filtered total, not the store count", async () => {
    const { result } = renderHook(() => useLedgerEvents({ type: "disposal" }), {
      wrapper: createQueryWrapper(),
    });

    await waitFor(() => {
      expect(result.current.isSuccess).toBe(true);
    });

    expect(result.current.data?.data).toHaveLength(1);
    expect(result.current.data?.data[0]?.type).toBe("disposal");
    expect(result.current.total).toBe(1);
    expect(result.current.totalPages).toBe(1);
    expect(result.current.hasNextPage).toBe(false);
  });

  it("sorts ascending when asked", async () => {
    const { result } = renderHook(() => useLedgerEvents({ order: "asc" }), {
      wrapper: createQueryWrapper(),
    });

    await waitFor(() => {
      expect(result.current.isSuccess).toBe(true);
    });

    expect(result.current.data?.data[0]?.id).toBe("evt_buy_24");
  });

  it("pages by offset without repeats or gaps", async () => {
    const { result, rerender } = renderHook(
      ({ page }: { page: number }) => useLedgerEvents({ page }),
      {
        wrapper: createQueryWrapper(),
        initialProps: { page: 1 },
      },
    );

    await waitFor(() => {
      expect(result.current.isSuccess).toBe(true);
    });

    const firstPage = ids(result.current);

    rerender({ page: 2 });

    await waitFor(() => {
      expect(result.current.page).toBe(2);
      expect(result.current.data?.data).toHaveLength(10);
    });

    const secondPage = ids(result.current);

    expect(result.current.hasPreviousPage).toBe(true);
    expect(result.current.hasNextPage).toBe(false);
    expect(result.current.totalPages).toBe(2);
    expect(new Set([...firstPage, ...secondPage]).size).toBe(
      firstPage.length + secondPage.length,
    );

    rerender({ page: 1 });

    await waitFor(() => {
      expect(ids(result.current)).toEqual(firstPage);
    });
  });

  it("reports the last page for a page past the end", async () => {
    const { result, rerender } = renderHook(
      ({ page, type }: { page: number; type: LedgerEventType | null }) =>
        useLedgerEvents({ page, type }),
      {
        wrapper: createQueryWrapper(),
        initialProps: { page: 99, type: null as LedgerEventType | null },
      },
    );

    await waitFor(() => {
      expect(result.current.isSuccess).toBe(true);
    });

    expect(result.current.data?.data).toHaveLength(0);
    expect(result.current.total).toBe(30);
    expect(result.current.totalPages).toBe(2);

    rerender({ page: result.current.totalPages, type: null });

    await waitFor(() => {
      expect(result.current.data?.data).toHaveLength(10);
    });

    expect(result.current.page).toBe(2);
  });
});
