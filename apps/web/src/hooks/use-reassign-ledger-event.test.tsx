import { act, renderHook } from "@testing-library/react";
import { makeDemoLedgerEvents, makeDemoSources } from "@zk-sats/core/fixtures";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ledgerRepository, listEvents, upsertSources } from "@/lib/db";
import { createQueryClient, createQueryWrapper } from "../test/query-wrapper";
import { useReassignLedgerEvent } from "./use-reassign-ledger-event";

afterEach(async () => {
  await ledgerRepository.clear();
});

describe("useReassignLedgerEvent", () => {
  it("moves the event to the stored target and invalidates the ledger key", async () => {
    await ledgerRepository.upsertEvents(makeDemoLedgerEvents());
    await upsertSources(makeDemoSources());

    const queryClient = createQueryClient();
    const invalidate = vi.spyOn(queryClient, "invalidateQueries");
    const { result } = renderHook(() => useReassignLedgerEvent(), {
      wrapper: createQueryWrapper(queryClient),
    });

    await act(async () => {
      await result.current.mutateAsync({
        id: "evt_buy_1",
        sourceId: "src_cold",
      });
    });

    const stored = (await listEvents()).find(
      (event) => event.id === "evt_buy_1",
    );

    expect(stored?.sourceId).toBe("src_cold");
    expect(stored?.sourceLabel).toBe("Cold storage");
    expect(invalidate).toHaveBeenCalledWith({ queryKey: ["ledger"] });
    expect(invalidate).toHaveBeenCalledTimes(1);
  });

  it("invalidates nothing when the target is not stored", async () => {
    await ledgerRepository.upsertEvents(makeDemoLedgerEvents());
    await upsertSources(makeDemoSources());
    const before = await listEvents();

    const queryClient = createQueryClient();
    const invalidate = vi.spyOn(queryClient, "invalidateQueries");
    const { result } = renderHook(() => useReassignLedgerEvent(), {
      wrapper: createQueryWrapper(queryClient),
    });

    await act(async () => {
      await result.current.mutateAsync({
        id: "evt_buy_1",
        sourceId: "src_missing",
      });
    });

    const stored = (await listEvents()).find(
      (event) => event.id === "evt_buy_1",
    );

    expect(stored?.sourceId).toBe("src_strike");
    expect(await listEvents()).toEqual(before);
    expect(invalidate).not.toHaveBeenCalled();
  });
});
