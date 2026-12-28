import type { LedgerEvent } from "@satbasis/core";
import { makeShortfallMovement } from "@satbasis/core/fixtures";
import { act, renderHook } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { ledgerRepository, listGroups } from "@/lib/db";
import { groupMovement } from "../test/ledger-helpers";
import { createQueryWrapper } from "../test/query-wrapper";
import { useUngroupLedgerEvent } from "./use-ungroup-ledger-event";

const seed = async () => {
  const { events, group } = groupMovement(makeShortfallMovement());

  await ledgerRepository.upsertEvents(events);
  await ledgerRepository.upsertGroups([group]);

  return group;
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
