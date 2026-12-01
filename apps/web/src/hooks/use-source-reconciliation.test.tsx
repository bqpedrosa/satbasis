import { renderHook, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  clearReconciliations,
  readReconciliation,
  saveReconciliation,
} from "@/lib/db";
import { createQueryWrapper } from "../test/query-wrapper";
import { makeReconciliationRecord } from "../test/reconciliation-fixtures";
import { useSourceReconciliation } from "./use-source-reconciliation";

vi.mock("@/lib/db", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/db")>();

  return { ...actual, readReconciliation: vi.fn(actual.readReconciliation) };
});

const record = makeReconciliationRecord;

beforeEach(async () => {
  vi.mocked(readReconciliation).mockClear();
  await clearReconciliations();
});

afterEach(async () => {
  vi.restoreAllMocks();
  await clearReconciliations();
});

describe("useSourceReconciliation", () => {
  it("reads the record stored for the account, by that account's id alone", async () => {
    await saveReconciliation(record());
    await saveReconciliation(record({ sourceId: "src_other", ledgerSats: 1 }));

    const { result } = renderHook(() => useSourceReconciliation("src_strike"), {
      wrapper: createQueryWrapper(),
    });

    await waitFor(() => {
      expect(result.current).toEqual({
        status: "settled",
        record: record(),
        deposits: [],
      });
    });

    expect(vi.mocked(readReconciliation).mock.calls).toEqual([["src_strike"]]);
  });

  it("settles an account that was never checked with no record", async () => {
    const { result } = renderHook(() => useSourceReconciliation("src_strike"), {
      wrapper: createQueryWrapper(),
    });

    await waitFor(() => {
      expect(result.current).toEqual({
        status: "settled",
        record: null,
        deposits: [],
      });
    });
  });

  it("reports a failed read with a retry", async () => {
    vi.mocked(readReconciliation).mockRejectedValueOnce(
      new Error("quota exceeded"),
    );

    const { result } = renderHook(() => useSourceReconciliation("src_strike"), {
      wrapper: createQueryWrapper(),
    });

    await waitFor(() => {
      expect(result.current).toMatchObject({ status: "failed" });
    });
    expect(result.current).toEqual({
      status: "failed",
      retry: expect.any(Function),
    });
  });
});
