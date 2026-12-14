import { renderHook, waitFor } from "@testing-library/react";
import type { LedgerEventType } from "@zk-sats/core";
import { describe, expect, it } from "vitest";
import { createQueryClient, createQueryWrapper } from "../test/query-wrapper";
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

  it("filters conjunctively by sourceId and type", async () => {
    const { result } = renderHook(
      () => useLedgerEvents({ sourceId: "src_cold", type: "selfTransferIn" }),
      { wrapper: createQueryWrapper() },
    );

    await waitFor(() => {
      expect(result.current.isSuccess).toBe(true);
    });

    expect(ids(result.current)).toEqual([
      "evt_transfer_in_paired",
      "evt_transfer_in_unpaired",
    ]);
    expect(result.current.data?.data[0]?.sourceId).toBe("src_cold");
    expect(result.current.total).toBe(2);
  });

  it("does not serve one source's page as another's", async () => {
    const queryClient = createQueryClient();
    const { result, rerender } = renderHook(
      ({ sourceId }: { sourceId: string | null }) =>
        useLedgerEvents({ sourceId }),
      {
        wrapper: createQueryWrapper(queryClient),
        initialProps: { sourceId: "src_cold" as string | null },
      },
    );

    await waitFor(() => {
      expect(ids(result.current)).toHaveLength(3);
      expect(
        result.current.data?.data.every(
          (event) => event.sourceId === "src_cold",
        ),
      ).toBe(true);
    });

    rerender({ sourceId: "src_strike" });

    await waitFor(() => {
      expect(result.current.data?.data[0]?.sourceId).toBe("src_strike");
    });
    expect(ids(result.current)).not.toContain("evt_transfer_in_paired");
    expect(
      queryClient
        .getQueryCache()
        .getAll()
        .some((query) => JSON.stringify(query.queryKey).includes("src_cold")),
    ).toBe(true);
  });

  it("does not serve the no-recorded-basis page as the unfiltered page, or the reverse (C9)", async () => {
    const queryClient = createQueryClient();
    const { result, rerender } = renderHook(
      ({ basis }: { basis: "noRecordedBasis" | null }) =>
        useLedgerEvents({ basis }),
      {
        wrapper: createQueryWrapper(queryClient),
        initialProps: { basis: null as "noRecordedBasis" | null },
      },
    );

    await waitFor(() => {
      expect(result.current.isSuccess).toBe(true);
    });
    expect(result.current.total).toBe(30);

    rerender({ basis: "noRecordedBasis" });

    await waitFor(() => {
      expect(ids(result.current)).toEqual(["evt_transfer_in_unpaired"]);
    });
    expect(result.current.total).toBe(1);
    expect(result.current.totalPages).toBe(1);

    rerender({ basis: null });

    await waitFor(() => {
      expect(result.current.total).toBe(30);
    });
    expect(ids(result.current)).toContain("evt_receipt_unknown");
    expect(
      queryClient
        .getQueryCache()
        .getAll()
        .some((query) =>
          JSON.stringify(query.queryKey).includes("noRecordedBasis"),
        ),
    ).toBe(true);
  });

  it("filters conjunctively by from and to bounds", async () => {
    const { result } = renderHook(
      () =>
        useLedgerEvents({
          from: Date.UTC(2024, 8, 27),
          to: Date.UTC(2024, 8, 28),
        }),
      { wrapper: createQueryWrapper() },
    );

    await waitFor(() => {
      expect(result.current.isSuccess).toBe(true);
    });

    expect(ids(result.current)).toEqual([
      "evt_transfer_in_paired",
      "evt_transfer_out_paired",
      "evt_buy_3",
    ]);
    expect(result.current.total).toBe(3);
  });

  it("does not serve one range's page as another's", async () => {
    const queryClient = createQueryClient();
    const from = Date.UTC(2024, 8, 27);
    const to = Date.UTC(2024, 8, 28);
    const { result, rerender } = renderHook(
      ({ range }: { range: { from: number; to: number } }) =>
        useLedgerEvents(range),
      {
        wrapper: createQueryWrapper(queryClient),
        initialProps: { range: { from, to } },
      },
    );

    await waitFor(() => {
      expect(ids(result.current)).toHaveLength(3);
    });

    rerender({
      range: { from: Date.UTC(2024, 8, 28), to: Date.UTC(2024, 8, 29) },
    });

    await waitFor(() => {
      expect(ids(result.current)).toEqual(["evt_buy_2"]);
    });
    expect(
      queryClient
        .getQueryCache()
        .getAll()
        .some((query) => JSON.stringify(query.queryKey).includes(String(from))),
    ).toBe(true);
  });
});
