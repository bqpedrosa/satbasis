import { act, renderHook } from "@testing-library/react";
import { groupLedgerEvents, type LedgerEvent } from "@zk-sats/core";
import { makeShortfallMovement } from "@zk-sats/core/fixtures";
import { afterEach, describe, expect, it } from "vitest";
import { ledgerRepository, listGroups } from "@/lib/db";
import { createQueryWrapper } from "../test/query-wrapper";
import { useUngroupLedgerEvent } from "./use-ungroup-ledger-event";

const seed = async () => {
  const movement = makeShortfallMovement();
  const result = groupLedgerEvents({
    events: movement.events,
    groups: [],
    outflowIds: movement.outflows.map((event) => event.id),
    inflowIds: movement.inflows.map((event) => event.id),
    now: 1_700_000_000_000,
  });

  if (result.outcome !== "written") {
    throw new Error("the fixture must group");
  }

  await ledgerRepository.upsertEvents(result.events);
  await ledgerRepository.upsertGroups([result.group]);

  return result.group;
};

afterEach(async () => {
  await ledgerRepository.clear();
});

describe("useUngroupLedgerEvent", () => {
  it("deletes the stored group and returns its members", async () => {
    const group = await seed();
    const { result } = renderHook(() => useUngroupLedgerEvent(), {
      wrapper: createQueryWrapper(),
    });

    let events: LedgerEvent[] | null | undefined;

    await act(async () => {
      events = await result.current.mutateAsync({ groupId: group.id });
    });

    expect(events).toHaveLength(4);
    expect(await listGroups()).toEqual([]);
  });
});
