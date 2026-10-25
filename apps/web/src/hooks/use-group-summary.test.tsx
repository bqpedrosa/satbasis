import { renderHook, waitFor } from "@testing-library/react";
import { groupLedgerEvents } from "@zk-sats/core";
import { makeShortfallMovement } from "@zk-sats/core/fixtures";
import { afterEach, describe, expect, it } from "vitest";
import { ledgerRepository } from "@/lib/db";
import { createQueryWrapper } from "../test/query-wrapper";
import { useGroupSummary } from "./use-group-summary";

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

describe("useGroupSummary", () => {
  it("reports the stored group's residual and its basis", async () => {
    const group = await seed();
    const { result } = renderHook(() => useGroupSummary(group.id), {
      wrapper: createQueryWrapper(),
    });

    await waitFor(() => {
      expect(result.current.summary).not.toBeNull();
    });

    expect(result.current.summary).toMatchObject({
      groupId: group.id,
      outflowNetSats: 297_000,
      inflowSats: 290_000,
      feeResidualSats: 7_000,
      feeResidualBasisMinor: 700,
    });
  });

  it("holds no summary when no group is selected", () => {
    const { result } = renderHook(() => useGroupSummary(null), {
      wrapper: createQueryWrapper(),
    });

    expect(result.current.summary).toBeNull();
  });
});
