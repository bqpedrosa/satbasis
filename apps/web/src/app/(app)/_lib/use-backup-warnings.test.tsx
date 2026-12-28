import { makeDemoLedgerEvents } from "@satbasis/core/fixtures";
import { act, renderHook, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it } from "vitest";
import { QUERY_KEYS, resetPreferences, setLastBackupAt } from "@/lib";
import { ledgerRepository } from "@/lib/db";
import {
  createQueryClient,
  createQueryWrapper,
} from "../../../test/query-wrapper";
import { useBackupWarnings } from "./use-backup-warnings";

const DAY_MS = 86_400_000;

const renderWarnings = () => {
  const queryClient = createQueryClient();
  const { result } = renderHook(() => useBackupWarnings(), {
    wrapper: createQueryWrapper(queryClient),
  });

  return { queryClient, result };
};

const seedLedger = async (): Promise<void> => {
  await ledgerRepository.upsertEvents(makeDemoLedgerEvents());
};

beforeEach(async () => {
  resetPreferences();
  await ledgerRepository.clear();
});

describe("useBackupWarnings", () => {
  it("warns once the last backup is three days old", async () => {
    await seedLedger();
    setLastBackupAt(Date.now() - 3 * DAY_MS);

    const { result } = renderWarnings();

    await waitFor(() => {
      expect(result.current).toHaveLength(1);
    });

    expect(result.current[0]).toEqual({
      id: "backup-age",
      kind: "backupAge",
      sourceId: null,
      label: null,
      count: 3,
      sats: null,
      checkedAt: null,
    });
  });

  it("does not warn while the last backup is younger than three days", async () => {
    await seedLedger();
    setLastBackupAt(Date.now() - 2 * DAY_MS);

    const { result } = renderWarnings();

    await waitFor(() => {
      expect(result.current).toEqual([]);
    });
  });

  it("does not warn about a backup time in the future", async () => {
    await seedLedger();
    setLastBackupAt(Date.now() + DAY_MS);

    const { result } = renderWarnings();

    await waitFor(() => {
      expect(result.current).toEqual([]);
    });
  });

  it("warns that no backup exists yet with a null count", async () => {
    await seedLedger();
    resetPreferences();

    const { result } = renderWarnings();

    await waitFor(() => {
      expect(result.current).toHaveLength(1);
    });

    expect(result.current[0]).toMatchObject({
      id: "backup-age",
      kind: "backupAge",
      count: null,
    });
    expect(result.current[0]?.count).not.toBe(0);
  });

  it("stays quiet before the user has entered any ledger event", async () => {
    resetPreferences();

    const { result } = renderWarnings();

    await waitFor(() => {
      expect(result.current).toEqual([]);
    });
  });

  it("stays quiet about an old backup while the ledger is empty", async () => {
    setLastBackupAt(Date.now() - 30 * DAY_MS);

    const { result } = renderWarnings();

    await waitFor(() => {
      expect(result.current).toEqual([]);
    });
  });

  it("drops the warning as soon as the last backup time is now", async () => {
    await seedLedger();
    setLastBackupAt(Date.now() - 4 * DAY_MS);

    const { result } = renderWarnings();

    await waitFor(() => {
      expect(result.current).toHaveLength(1);
    });

    act(() => {
      setLastBackupAt(Date.now());
    });

    await waitFor(() => {
      expect(result.current).toEqual([]);
    });
  });

  it("counts the ledger through its own query", async () => {
    await seedLedger();

    const { queryClient } = renderWarnings();

    await waitFor(() => {
      expect(
        queryClient.getQueryState(QUERY_KEYS.ledger.eventCount)?.status,
      ).toBe("success");
    });

    expect(queryClient.getQueryData(QUERY_KEYS.ledger.eventCount)).toBe(
      makeDemoLedgerEvents().length,
    );
  });
});
