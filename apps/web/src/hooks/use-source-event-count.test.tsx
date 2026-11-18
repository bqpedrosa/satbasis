import { act, renderHook, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { QUERY_KEYS } from "@/lib";
import { ledgerRepository } from "@/lib/db";
import { makeAcquisitionEvent } from "../test/backup-fixtures";
import { createQueryClient, createQueryWrapper } from "../test/query-wrapper";
import { useSourceEventCount } from "./use-source-event-count";

beforeEach(async () => {
  await ledgerRepository.clear();
  await ledgerRepository.upsertEvents([
    makeAcquisitionEvent({ id: "evt_a", externalId: "tx_a" }),
    makeAcquisitionEvent({
      id: "evt_b",
      externalId: "tx_b",
      sourceId: "src_other",
      sourceLabel: "Other",
    }),
    makeAcquisitionEvent({ id: "evt_c", externalId: "tx_c" }),
  ]);
});

afterEach(async () => {
  vi.restoreAllMocks();
  await ledgerRepository.clear();
});

describe("useSourceEventCount", () => {
  it("counts only the entries whose sourceId is the account's", async () => {
    const { result } = renderHook(() => useSourceEventCount("src_strike"), {
      wrapper: createQueryWrapper(),
    });

    await waitFor(() => {
      expect(result.current).toEqual({ status: "settled", count: 2 });
    });
  });

  it("reports zero for an account that owns no entries", async () => {
    const { result } = renderHook(() => useSourceEventCount("src_empty"), {
      wrapper: createQueryWrapper(),
    });

    await waitFor(() => {
      expect(result.current).toEqual({ status: "settled", count: 0 });
    });
  });

  it("reports checking while the count read is in flight", async () => {
    const stored = await ledgerRepository.listEvents();
    let release: (events: typeof stored) => void = () => {};
    const pending = new Promise<typeof stored>((resolve) => {
      release = resolve;
    });
    vi.spyOn(ledgerRepository, "listEvents").mockImplementation(() => pending);
    const { result } = renderHook(() => useSourceEventCount("src_strike"), {
      wrapper: createQueryWrapper(),
    });

    await waitFor(() => {
      expect(ledgerRepository.listEvents).toHaveBeenCalled();
    });
    expect(result.current).toEqual({ status: "checking" });

    release(stored);

    await waitFor(() => {
      expect(result.current).toEqual({ status: "settled", count: 2 });
    });
  });

  it("reports failed when the count read ends in error", async () => {
    vi.spyOn(ledgerRepository, "listEvents").mockRejectedValue(
      new Error("the ledger is unavailable"),
    );
    const { result } = renderHook(() => useSourceEventCount("src_strike"), {
      wrapper: createQueryWrapper(),
    });

    await waitFor(() => {
      expect(result.current).toEqual({
        status: "failed",
        retry: expect.any(Function),
      });
    });
  });

  it("settles the count when a retry succeeds", async () => {
    const stored = await ledgerRepository.listEvents();
    vi.spyOn(ledgerRepository, "listEvents")
      .mockRejectedValueOnce(new Error("the ledger is unavailable"))
      .mockResolvedValue(stored);
    const { result } = renderHook(() => useSourceEventCount("src_strike"), {
      wrapper: createQueryWrapper(),
    });

    await waitFor(() => {
      expect(result.current).toEqual({
        status: "failed",
        retry: expect.any(Function),
      });
    });

    act(() => {
      if (result.current.status === "failed") {
        result.current.retry();
      }
    });

    await waitFor(() => {
      expect(result.current).toEqual({ status: "settled", count: 2 });
    });
    expect(ledgerRepository.listEvents).toHaveBeenCalledTimes(2);
  });

  it("reports checking while the retry is in flight", async () => {
    let rejectFirst: (error: Error) => void = () => {};
    const first = new Promise<never>((_resolve, reject) => {
      rejectFirst = reject;
    });
    const stored = await ledgerRepository.listEvents();
    let releaseRetry: (events: typeof stored) => void = () => {};
    const retry = new Promise<typeof stored>((resolve) => {
      releaseRetry = resolve;
    });
    vi.spyOn(ledgerRepository, "listEvents")
      .mockImplementationOnce(() => first)
      .mockImplementationOnce(() => retry);
    const { result } = renderHook(() => useSourceEventCount("src_strike"), {
      wrapper: createQueryWrapper(),
    });

    rejectFirst(new Error("the ledger is unavailable"));

    await waitFor(() => {
      expect(result.current).toEqual({
        status: "failed",
        retry: expect.any(Function),
      });
    });

    act(() => {
      if (result.current.status === "failed") {
        result.current.retry();
      }
    });

    await waitFor(() => {
      expect(result.current).toEqual({ status: "checking" });
    });

    releaseRetry(stored);

    await waitFor(() => {
      expect(result.current).toEqual({ status: "settled", count: 2 });
    });
  });

  it("reports failed again when the retry fails again", async () => {
    vi.spyOn(ledgerRepository, "listEvents").mockRejectedValue(
      new Error("the ledger is unavailable"),
    );
    const { result } = renderHook(() => useSourceEventCount("src_strike"), {
      wrapper: createQueryWrapper(),
    });

    await waitFor(() => {
      expect(result.current).toEqual({
        status: "failed",
        retry: expect.any(Function),
      });
    });

    act(() => {
      if (result.current.status === "failed") {
        result.current.retry();
      }
    });

    await waitFor(() => {
      expect(ledgerRepository.listEvents).toHaveBeenCalledTimes(2);
    });
    expect(result.current).toEqual({
      status: "failed",
      retry: expect.any(Function),
    });
  });

  it("reports failed after a failure while the cache holds an earlier count", async () => {
    const queryClient = createQueryClient();
    const seeded = renderHook(() => useSourceEventCount("src_strike"), {
      wrapper: createQueryWrapper(queryClient),
    });

    await waitFor(() => {
      expect(seeded.result.current).toEqual({ status: "settled", count: 2 });
    });
    seeded.unmount();

    vi.spyOn(ledgerRepository, "listEvents").mockRejectedValue(
      new Error("the ledger is unavailable"),
    );
    const { result } = renderHook(() => useSourceEventCount("src_strike"), {
      wrapper: createQueryWrapper(queryClient),
    });

    await waitFor(() => {
      expect(result.current).toEqual({
        status: "failed",
        retry: expect.any(Function),
      });
    });
    expect(
      queryClient.getQueryData(
        QUERY_KEYS.ledger.sourceEventCount("src_strike"),
      ),
    ).toBe(2);
  });
});
