import type { LedgerEvent } from "@satbasis/core";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, renderHook } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { transferAt } from "../test/ledger-helpers";
import { createQueryWrapper } from "../test/query-wrapper";
import {
  useClassifyLedgerEvent,
  usePairLedgerEvents,
  useUnpairLedgerEvent,
} from "./use-ledger-mutations";

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe("usePairLedgerEvents", () => {
  it("links two unpaired transfers", async () => {
    const { result } = renderHook(() => usePairLedgerEvents(), {
      wrapper: createQueryWrapper(),
    });

    let events: LedgerEvent[] | null | undefined;

    await act(async () => {
      events = await result.current.mutateAsync({
        id: "evt_transfer_out_unpaired",
        counterpartId: "evt_transfer_in_unpaired",
      });
    });

    expect(transferAt(events, "evt_transfer_out_unpaired")?.pairedEventId).toBe(
      "evt_transfer_in_unpaired",
    );
  });
});

describe("useUnpairLedgerEvent", () => {
  it("breaks an existing pair", async () => {
    const { result } = renderHook(() => useUnpairLedgerEvent(), {
      wrapper: createQueryWrapper(),
    });

    let events: LedgerEvent[] | null | undefined;

    await act(async () => {
      events = await result.current.mutateAsync({
        id: "evt_transfer_out_paired",
      });
    });

    expect(
      transferAt(events, "evt_transfer_out_paired")?.pairedEventId,
    ).toBeNull();
  });
});

describe("useClassifyLedgerEvent", () => {
  it("promotes an unknown receipt to an acquisition", async () => {
    const { result } = renderHook(() => useClassifyLedgerEvent(), {
      wrapper: createQueryWrapper(),
    });

    let event: LedgerEvent | null | undefined;

    await act(async () => {
      event = await result.current.mutateAsync({
        id: "evt_receipt_unknown",
        classification: "mining",
        basisMinor: 12_345,
      });
    });

    expect(event?.type).toBe("acquisition");
    expect(event?.type === "acquisition" && event.classification).toBe(
      "mining",
    );
    expect(event?.type === "acquisition" && event.basisProvenance).toBe("user");
    expect(event?.type === "acquisition" && event.amountMinor).toBe(12_345);
  });
});

describe("ledger mutations", () => {
  it("invalidates the ledger feed after a mutation", async () => {
    const queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });
    const invalidateSpy = vi.spyOn(queryClient, "invalidateQueries");
    const wrapper = ({ children }: { children: ReactNode }) => (
      <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
    );
    const { result } = renderHook(() => usePairLedgerEvents(), { wrapper });

    await act(async () => {
      await result.current.mutateAsync({
        id: "evt_transfer_out_unpaired",
        counterpartId: "evt_transfer_in_unpaired",
      });
    });

    expect(invalidateSpy).toHaveBeenCalledWith({ queryKey: ["ledger"] });
  });

  it("write to the local store without an HTTP request", async () => {
    const fetchSpy = vi.fn();
    vi.stubGlobal("fetch", fetchSpy);

    const pair = renderHook(() => usePairLedgerEvents(), {
      wrapper: createQueryWrapper(),
    });
    const unpair = renderHook(() => useUnpairLedgerEvent(), {
      wrapper: createQueryWrapper(),
    });
    const classify = renderHook(() => useClassifyLedgerEvent(), {
      wrapper: createQueryWrapper(),
    });

    await act(async () => {
      await pair.result.current.mutateAsync({
        id: "evt_transfer_out_unpaired",
        counterpartId: "evt_transfer_in_unpaired",
      });
      await unpair.result.current.mutateAsync({
        id: "evt_transfer_out_paired",
      });
      await classify.result.current.mutateAsync({
        id: "evt_receipt_unknown",
        classification: "mining",
        basisMinor: 12_345,
      });
    });

    expect(fetchSpy).not.toHaveBeenCalled();
  });
});
