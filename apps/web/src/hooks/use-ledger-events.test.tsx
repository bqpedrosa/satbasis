import { act, renderHook, waitFor } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { createQueryWrapper } from "../test/query-wrapper";
import { useLedgerEvents } from "./use-ledger-events";

describe("useLedgerEvents", () => {
  it("loads the first page and knows a next page exists", async () => {
    const { result } = renderHook(() => useLedgerEvents(), {
      wrapper: createQueryWrapper(),
    });

    await waitFor(() => {
      expect(result.current.isSuccess).toBe(true);
    });

    expect(result.current.data?.data).toHaveLength(20);
    expect(result.current.pageIndex).toBe(0);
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

  it("walks forward and back through cursor pages", async () => {
    const { result } = renderHook(() => useLedgerEvents(), {
      wrapper: createQueryWrapper(),
    });

    await waitFor(() => {
      expect(result.current.isSuccess).toBe(true);
    });

    act(() => {
      result.current.goToNextPage();
    });

    await waitFor(() => {
      expect(result.current.data?.data).toHaveLength(10);
    });

    expect(result.current.pageIndex).toBe(1);
    expect(result.current.hasPreviousPage).toBe(true);
    expect(result.current.hasNextPage).toBe(false);

    act(() => {
      result.current.goToPreviousPage();
    });

    await waitFor(() => {
      expect(result.current.pageIndex).toBe(0);
    });
    await waitFor(() => {
      expect(result.current.data?.data).toHaveLength(20);
    });
  });
});
