import { renderHook, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ledgerRepository } from "@/lib/db";
import { makeAcquisitionEvent } from "../test/backup-fixtures";
import { createQueryWrapper } from "../test/query-wrapper";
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
      expect(result.current.count).toBe(2);
    });
  });

  it("reports zero for an account that owns no entries", async () => {
    const { result } = renderHook(() => useSourceEventCount("src_empty"), {
      wrapper: createQueryWrapper(),
    });

    await waitFor(() => {
      expect(result.current.count).toBe(0);
    });
  });

  it("reports no count until a read has settled since the hook mounted", async () => {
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
    expect(result.current.count).toBeUndefined();

    release(stored);

    await waitFor(() => {
      expect(result.current.count).toBe(2);
    });
  });
});
