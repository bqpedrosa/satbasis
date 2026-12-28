import type { LedgerEvent } from "@satbasis/core";
import { QueryClient } from "@tanstack/react-query";
import { act, renderHook } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { listEvents, upsertEvents } from "@/lib/db";
import { pendingOutflowEvent, transferAt } from "../test/ledger-helpers";
import { createQueryWrapper } from "../test/query-wrapper";
import { useDeclareDisposal } from "./use-declare-disposal";

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe("useDeclareDisposal", () => {
  it("invalidates the ledger feed after a declaration", async () => {
    await upsertEvents([pendingOutflowEvent(await listEvents())]);
    const queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });
    const invalidateSpy = vi.spyOn(queryClient, "invalidateQueries");
    const { result } = renderHook(() => useDeclareDisposal(), {
      wrapper: createQueryWrapper(queryClient),
    });

    let events: LedgerEvent[] | null | undefined;

    await act(async () => {
      events = await result.current.mutateAsync({
        id: "evt_transfer_out_pending",
      });
    });

    expect(transferAt(events, "evt_transfer_out_pending")?.pairingStatus).toBe(
      "disposed",
    );
    expect(invalidateSpy).toHaveBeenCalledWith({ queryKey: ["ledger"] });
  });

  it("writes to the local store without an HTTP request", async () => {
    const fetchSpy = vi.fn();
    vi.stubGlobal("fetch", fetchSpy);
    await upsertEvents([pendingOutflowEvent(await listEvents())]);

    const { result } = renderHook(() => useDeclareDisposal(), {
      wrapper: createQueryWrapper(),
    });

    await act(async () => {
      await result.current.mutateAsync({ id: "evt_transfer_out_pending" });
    });

    expect(fetchSpy).not.toHaveBeenCalled();
  });
});
