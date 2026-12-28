import { makeShortfallMovement } from "@satbasis/core/fixtures";
import { act, renderHook } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import {
  type GroupStoredOutcome,
  ledgerRepository,
  listGroups,
} from "@/lib/db";
import { createQueryWrapper } from "../test/query-wrapper";
import { useGroupLedgerEvents } from "./use-group-ledger-events";

const seed = async () => {
  const movement = makeShortfallMovement();

  await ledgerRepository.upsertEvents(movement.events);

  return movement;
};

afterEach(async () => {
  await ledgerRepository.clear();
});

describe("useGroupLedgerEvents", () => {
  it("writes the movement the selection asserts", async () => {
    const movement = await seed();
    const { result } = renderHook(() => useGroupLedgerEvents(), {
      wrapper: createQueryWrapper(),
    });

    let outcome: GroupStoredOutcome | undefined;

    await act(async () => {
      outcome = await result.current.mutateAsync({
        outflowIds: movement.outflows.map((event) => event.id),
        inflowIds: movement.inflows.map((event) => event.id),
      });
    });

    expect(outcome?.outcome).toBe("written");
    expect(await listGroups()).toHaveLength(1);
  });

  it("returns the refusal for a movement whose inflows exceed the net", async () => {
    const movement = await seed();
    const { result } = renderHook(() => useGroupLedgerEvents(), {
      wrapper: createQueryWrapper(),
    });

    let outcome: GroupStoredOutcome | undefined;

    await act(async () => {
      outcome = await result.current.mutateAsync({
        outflowIds: [movement.outflows[0]?.id ?? ""],
        inflowIds: movement.inflows.map((event) => event.id),
      });
    });

    expect(outcome).toEqual({
      outcome: "refused",
      excessSats: 191_000,
      message: expect.stringContaining("191000"),
    });
    expect(await listGroups()).toEqual([]);
  });
});
