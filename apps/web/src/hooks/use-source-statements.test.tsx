import { act, renderHook, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { QUERY_KEYS } from "@/lib";
import { clearStatements, saveStatements, statementRepository } from "@/lib/db";
import { makeStatementRecord } from "../test/backup-fixtures";
import { createQueryClient, createQueryWrapper } from "../test/query-wrapper";
import { useSourceStatements } from "./use-source-statements";

beforeEach(async () => {
  await clearStatements();
  await saveStatements([
    makeStatementRecord({ fileName: "a.csv" }),
    makeStatementRecord({ fileName: "b.csv" }),
    makeStatementRecord({ sourceId: "src_other", fileName: "c.csv" }),
  ]);
});

afterEach(async () => {
  vi.restoreAllMocks();
  await clearStatements();
});

const expectFailedState = (
  statements: ReturnType<typeof useSourceStatements>,
): void => {
  expect(statements).toEqual({
    status: "failed",
    retry: expect.any(Function),
  });
};

describe("useSourceStatements", () => {
  it("reads only the account's statement records", async () => {
    const { result } = renderHook(() => useSourceStatements("src_strike"), {
      wrapper: createQueryWrapper(),
    });

    await waitFor(() => {
      expect(result.current).toEqual({
        status: "settled",
        records: [
          makeStatementRecord({ fileName: "a.csv" }),
          makeStatementRecord({ fileName: "b.csv" }),
        ],
      });
    });
  });

  it("settles an account that received no statement with no records", async () => {
    const { result } = renderHook(() => useSourceStatements("src_wallet"), {
      wrapper: createQueryWrapper(),
    });

    await waitFor(() => {
      expect(result.current).toEqual({ status: "settled", records: [] });
    });
  });

  it("reports checking while the read is in flight", async () => {
    const stored =
      await statementRepository.listStatementsForSource("src_strike");
    let release: (records: typeof stored) => void = () => {};
    const pending = new Promise<typeof stored>((resolve) => {
      release = resolve;
    });
    vi.spyOn(statementRepository, "listStatementsForSource").mockImplementation(
      () => pending,
    );
    const { result } = renderHook(() => useSourceStatements("src_strike"), {
      wrapper: createQueryWrapper(),
    });

    await waitFor(() => {
      expect(statementRepository.listStatementsForSource).toHaveBeenCalled();
    });
    expect(result.current).toEqual({ status: "checking" });

    release(stored);

    await waitFor(() => {
      expect(result.current).toEqual({ status: "settled", records: stored });
    });
  });

  it("reports failed when the read ends in error and settles on a retry", async () => {
    const stored =
      await statementRepository.listStatementsForSource("src_strike");
    vi.spyOn(statementRepository, "listStatementsForSource")
      .mockRejectedValueOnce(new Error("the store is unavailable"))
      .mockResolvedValue(stored);
    const { result } = renderHook(() => useSourceStatements("src_strike"), {
      wrapper: createQueryWrapper(),
    });

    await waitFor(() => {
      expectFailedState(result.current);
    });

    act(() => {
      if (result.current.status === "failed") {
        result.current.retry();
      }
    });

    await waitFor(() => {
      expect(result.current).toEqual({ status: "settled", records: stored });
    });
  });

  it("keys the read by the account so two accounts do not share a cache entry", async () => {
    const queryClient = createQueryClient();
    const { result } = renderHook(() => useSourceStatements("src_other"), {
      wrapper: createQueryWrapper(queryClient),
    });

    await waitFor(() => {
      expect(result.current).toEqual({
        status: "settled",
        records: [
          makeStatementRecord({ sourceId: "src_other", fileName: "c.csv" }),
        ],
      });
    });
    expect(
      queryClient.getQueryData(QUERY_KEYS.statements.forSource("src_other")),
    ).toEqual([
      makeStatementRecord({ sourceId: "src_other", fileName: "c.csv" }),
    ]);
    expect(
      queryClient.getQueryData(QUERY_KEYS.statements.forSource("src_strike")),
    ).toBeUndefined();
  });
});
