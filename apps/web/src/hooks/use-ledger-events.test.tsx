import { act, renderHook, waitFor } from "@testing-library/react";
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
    expect(result.current.pageNumber).toBe(0);
    expect(result.current.hasPreviousPage).toBe(false);
    expect(result.current.hasNextPage).toBe(true);
  });

  it("filters by ledger taxonomy", async () => {
    const { result } = renderHook(() => useLedgerEvents({ type: "disposal" }), {
      wrapper: createQueryWrapper(),
    });

    await waitFor(() => {
      expect(result.current.isSuccess).toBe(true);
    });

    expect(result.current.data?.data).toHaveLength(1);
    expect(result.current.data?.data[0]?.type).toBe("disposal");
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

  it("walks forward and back through cursor pages without repeats or gaps", async () => {
    const { result } = renderHook(() => useLedgerEvents(), {
      wrapper: createQueryWrapper(),
    });

    await waitFor(() => {
      expect(result.current.isSuccess).toBe(true);
    });

    const firstPage = ids(result.current);

    act(() => {
      result.current.goToNextPage();
    });

    await waitFor(() => {
      expect(result.current.pageNumber).toBe(1);
      expect(result.current.data?.data).toHaveLength(10);
    });

    const secondPage = ids(result.current);

    expect(result.current.hasPreviousPage).toBe(true);
    expect(result.current.hasNextPage).toBe(false);
    expect(new Set([...firstPage, ...secondPage]).size).toBe(
      firstPage.length + secondPage.length,
    );

    act(() => {
      result.current.goToPreviousPage();
    });

    await waitFor(() => {
      expect(result.current.pageNumber).toBe(0);
      expect(result.current.data?.data).toHaveLength(20);
    });

    expect(ids(result.current)).toEqual(firstPage);
  });

  it("stays on the only page when no next cursor exists", async () => {
    const { result } = renderHook(() => useLedgerEvents({ type: "disposal" }), {
      wrapper: createQueryWrapper(),
    });

    await waitFor(() => {
      expect(result.current.isSuccess).toBe(true);
    });

    act(() => {
      result.current.goToNextPage();
    });

    expect(result.current.pageNumber).toBe(0);
    expect(result.current.data?.data).toHaveLength(1);
  });

  it("stays on the first page when no previous cursor exists", async () => {
    const { result } = renderHook(() => useLedgerEvents(), {
      wrapper: createQueryWrapper(),
    });

    await waitFor(() => {
      expect(result.current.isSuccess).toBe(true);
    });

    act(() => {
      result.current.goToPreviousPage();
    });

    expect(result.current.pageNumber).toBe(0);
    expect(result.current.data?.data).toHaveLength(20);
  });

  it("resets to the first page when the filter changes", async () => {
    const { result, rerender } = renderHook(
      ({ type }: { type: LedgerEventType | null }) => useLedgerEvents({ type }),
      {
        wrapper: createQueryWrapper(),
        initialProps: { type: null as LedgerEventType | null },
      },
    );

    await waitFor(() => {
      expect(result.current.isSuccess).toBe(true);
    });

    act(() => {
      result.current.goToNextPage();
    });

    await waitFor(() => {
      expect(result.current.pageNumber).toBe(1);
    });

    rerender({ type: "disposal" });

    await waitFor(() => {
      expect(result.current.data?.data).toHaveLength(1);
    });

    expect(result.current.pageNumber).toBe(0);
    expect(result.current.hasPreviousPage).toBe(false);
  });
});
