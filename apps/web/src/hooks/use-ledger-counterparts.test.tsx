import { makeConsolidationChain } from "@satbasis/core/fixtures";
import { act, renderHook, waitFor } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { upsertEvents } from "@/lib/db";
import { makeDemoLedgerEvents } from "@/mocks";
import { groupMovement, pairedDemoTransfer } from "../test/ledger-helpers";
import { createQueryClient, createQueryWrapper } from "../test/query-wrapper";
import { useInvalidateLedger } from "./use-invalidate-ledger";
import { useLedgerCounterparts } from "./use-ledger-counterparts";

const renderCounterparts = (
  events: ReturnType<typeof pairedDemoTransfer>["inflow"][],
  groups: Parameters<typeof useLedgerCounterparts>[1] = [],
) =>
  renderHook(() => useLedgerCounterparts(events, groups), {
    wrapper: createQueryWrapper(),
  });

describe("useLedgerCounterparts", () => {
  it("fetches a page-absent counterpart by id", async () => {
    const { inflow, outflow } = pairedDemoTransfer(makeDemoLedgerEvents());
    const { result } = renderCounterparts([inflow]);

    await waitFor(() => {
      expect(result.current.get(outflow.id)?.sourceLabel).toBe("Strike");
    });
    expect(result.current.get(outflow.id)?.id).toBe(outflow.id);
  });

  it("does not fetch a counterpart already on the page", async () => {
    const { inflow, outflow } = pairedDemoTransfer(makeDemoLedgerEvents());
    const { result } = renderCounterparts([inflow, outflow]);

    expect(result.current.size).toBe(0);
    expect(result.current.get(outflow.id)).toBeUndefined();
  });

  it("does not fetch a counterpart for a group-claimed event", async () => {
    const { events, group } = groupMovement(makeConsolidationChain());
    const outflow = events.find(
      (event) => event.id === group.outflowEventIds[0],
    );

    if (outflow === undefined || outflow.type !== "selfTransferOut") {
      throw new Error("the group must carry an outflow");
    }

    const claimed = {
      ...outflow,
      pairedEventId: "evt_transfer_out_paired",
    };
    const { result } = renderCounterparts([claimed], [group]);

    expect(result.current.size).toBe(0);
    expect(result.current.get("evt_transfer_out_paired")).toBeUndefined();
  });

  it("refreshes when a landed ledger write invalidates the ledger key", async () => {
    const { inflow, outflow } = pairedDemoTransfer(makeDemoLedgerEvents());
    if (outflow.type !== "selfTransferOut") {
      throw new Error("the fixture must carry an outflow");
    }

    const queryClient = createQueryClient();
    const { result } = renderHook(
      () => {
        const invalidate = useInvalidateLedger();
        const counterparts = useLedgerCounterparts([inflow], []);

        return { invalidate, counterparts };
      },
      { wrapper: createQueryWrapper(queryClient) },
    );

    await waitFor(() => {
      expect(result.current.counterparts.get(outflow.id)?.sourceLabel).toBe(
        "Strike",
      );
    });

    await upsertEvents([{ ...outflow, sourceLabel: "Renamed Strike" }]);
    await act(async () => {
      await result.current.invalidate();
    });

    await waitFor(() => {
      expect(result.current.counterparts.get(outflow.id)?.sourceLabel).toBe(
        "Renamed Strike",
      );
    });
  });
});
