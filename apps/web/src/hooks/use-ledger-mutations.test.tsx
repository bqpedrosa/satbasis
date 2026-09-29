import { act, renderHook } from "@testing-library/react";
import type { LedgerEvent } from "@zk-sats/core";
import { describe, expect, it } from "vitest";
import { createQueryWrapper } from "../test/query-wrapper";
import {
  useClassifyLedgerEvent,
  usePairLedgerEvents,
  useUnpairLedgerEvent,
} from "./use-ledger-mutations";

describe("usePairLedgerEvents", () => {
  it("links two unpaired transfers", async () => {
    const { result } = renderHook(() => usePairLedgerEvents(), {
      wrapper: createQueryWrapper(),
    });

    let events: LedgerEvent[] | undefined;

    await act(async () => {
      events = await result.current.mutateAsync({
        id: "evt_transfer_out_unpaired",
        counterpartId: "evt_transfer_in_unpaired",
      });
    });

    expect(
      events?.find((event) => event.id === "evt_transfer_out_unpaired")
        ?.pairedEventId,
    ).toBe("evt_transfer_in_unpaired");
  });
});

describe("useUnpairLedgerEvent", () => {
  it("breaks an existing pair", async () => {
    const { result } = renderHook(() => useUnpairLedgerEvent(), {
      wrapper: createQueryWrapper(),
    });

    let events: LedgerEvent[] | undefined;

    await act(async () => {
      events = await result.current.mutateAsync({
        id: "evt_transfer_out_paired",
      });
    });

    expect(events?.every((event) => event.pairedEventId === null)).toBe(true);
  });
});

describe("useClassifyLedgerEvent", () => {
  it("promotes an unknown receipt to an acquisition", async () => {
    const { result } = renderHook(() => useClassifyLedgerEvent(), {
      wrapper: createQueryWrapper(),
    });

    let event: LedgerEvent | undefined;

    await act(async () => {
      event = await result.current.mutateAsync({
        id: "evt_receipt_unknown",
        classification: "mining",
        basisMinor: 12_345,
      });
    });

    expect(event?.type).toBe("acquisition");
    expect(event?.classification).toBe("mining");
    expect(event?.basisProvenance).toBe("user");
    expect(event?.amountMinor).toBe(12_345);
  });
});
