import { renderHook, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { ledgerRepository } from "@/lib/db";
import { makeTransferGroup } from "../test/backup-fixtures";
import { createQueryWrapper } from "../test/query-wrapper";
import { useLedgerGroups } from "./use-ledger-groups";

afterEach(async () => {
  await ledgerRepository.clear();
});

describe("useLedgerGroups", () => {
  it("reads the stored groups", async () => {
    const group = makeTransferGroup();

    await ledgerRepository.upsertGroups([group]);

    const { result } = renderHook(() => useLedgerGroups(), {
      wrapper: createQueryWrapper(),
    });

    await waitFor(() => {
      expect(result.current.groups).toEqual([group]);
    });
  });

  it("reports no groups for a log that holds none", async () => {
    const { result } = renderHook(() => useLedgerGroups(), {
      wrapper: createQueryWrapper(),
    });

    await waitFor(() => {
      expect(result.current.isPending).toBe(false);
    });
    expect(result.current.groups).toEqual([]);
  });
});
