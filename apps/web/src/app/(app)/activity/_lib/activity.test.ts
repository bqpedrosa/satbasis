import {
  LEDGER_EVENT_ID_NAMESPACE,
  makeLedgerEventId,
  type UnderivedSpend,
} from "@satbasis/core";
import {
  makeConsolidationChain,
  makeDemoSources,
  makeExcessPair,
} from "@satbasis/core/fixtures";
import { describe, expect, it } from "vitest";
import { makeDemoLedgerEvents } from "@/mocks";
import {
  flooredOutflowEvent,
  groupMovement,
  pairedDemoTransfer,
  receiptWithoutAmount,
  transferAt,
  WALLET_SPEND_TXID,
} from "../../../../test/ledger-helpers";
import {
  balancesSingly,
  buildLedgerMovements,
  getFiatAmountMinor,
  getGroupCandidates,
  getPairCandidates,
  isOpenTransfer,
  isSourceRemoved,
  isTransferWithoutRecordedCounterpart,
  residueOf,
} from "./activity";

describe("buildLedgerMovements", () => {
  it("collapses a paired transfer into a single row", () => {
    const events = makeDemoLedgerEvents();
    const movements = buildLedgerMovements(events);
    const paired = movements.find(
      (movement) => movement.event.id === "evt_transfer_out_paired",
    );

    expect(movements).toHaveLength(events.length - 1);
    expect(paired?.counterpart?.id).toBe("evt_transfer_in_paired");
    expect(
      movements.some(
        (movement) => movement.event.id === "evt_transfer_in_paired",
      ),
    ).toBe(false);
  });

  it("keeps a visible inflow whose outflow is supplied by id", () => {
    const { outflow, inflow } = pairedDemoTransfer(makeDemoLedgerEvents());

    const movements = buildLedgerMovements(
      [inflow],
      [],
      new Map([[outflow.id, outflow]]),
    );

    expect(movements).toHaveLength(1);
    expect(movements[0]?.event.id).toBe("evt_transfer_in_paired");
    expect(movements[0]?.counterpart?.id).toBe("evt_transfer_out_paired");
  });

  it("names a counterpart on another page for a visible outflow", () => {
    const { outflow, inflow } = pairedDemoTransfer(makeDemoLedgerEvents());

    const movements = buildLedgerMovements(
      [outflow],
      [],
      new Map([[inflow.id, inflow]]),
    );

    expect(movements).toHaveLength(1);
    expect(movements[0]?.counterpart?.id).toBe("evt_transfer_in_paired");
  });
});

describe("getPairCandidates", () => {
  it("offers unpaired transfers of the opposite direction", () => {
    const events = makeDemoLedgerEvents();
    const out = events.find(
      (event) => event.id === "evt_transfer_out_unpaired",
    );

    expect(out && getPairCandidates(out, events).map((c) => c.id)).toEqual([
      "evt_transfer_in_unpaired",
    ]);
  });

  it("offers a dismissed transfer of the opposite direction", () => {
    const events = makeDemoLedgerEvents();
    const unpairedOut = transferAt(events, "evt_transfer_out_unpaired");

    if (unpairedOut?.type !== "selfTransferOut") {
      throw new Error("the fixture must carry an unpaired outflow");
    }

    const dismissedOut = {
      ...unpairedOut,
      id: "evt_transfer_out_dismissed",
      pairingStatus: "dismissed" as const,
    };
    const dismissedIn = {
      ...unpairedOut,
      id: "evt_transfer_in_dismissed",
      type: "selfTransferIn" as const,
      pairingStatus: "dismissed" as const,
    };
    const withDismissed = [...events, dismissedOut, dismissedIn];

    expect(
      getPairCandidates(dismissedOut, withDismissed).map((c) => c.id),
    ).toEqual(["evt_transfer_in_unpaired", "evt_transfer_in_dismissed"]);
  });

  it("offers a declared outflow as a pair candidate of the opposite direction", () => {
    const events = makeDemoLedgerEvents();
    const unpairedOut = events.find(
      (event) => event.id === "evt_transfer_out_unpaired",
    );

    if (unpairedOut?.type !== "selfTransferOut") {
      throw new Error("the fixture must carry an unpaired outflow");
    }

    const declared = {
      ...unpairedOut,
      pairingStatus: "disposed" as const,
    };

    expect(getPairCandidates(declared, events).map((c) => c.id)).toEqual([
      "evt_transfer_in_unpaired",
    ]);
  });

  it("returns nothing for a non-transfer event", () => {
    const events = makeDemoLedgerEvents();
    const acquisition = events.find((event) => event.type === "acquisition");

    expect(acquisition && getPairCandidates(acquisition, events)).toEqual([]);
  });

  it("returns nothing for a transfer that records a counterpart", () => {
    const events = makeDemoLedgerEvents();
    const paired = transferAt(events, "evt_transfer_out_paired");

    expect(paired?.pairedEventId).not.toBeNull();
    expect(paired && getPairCandidates(paired, events)).toEqual([]);
  });

  it("offers a pending transfer that has no counterpart", () => {
    const events = makeDemoLedgerEvents();
    const unpairedOut = events.find(
      (event) => event.id === "evt_transfer_out_unpaired",
    );

    if (unpairedOut?.type !== "selfTransferOut") {
      throw new Error("the fixture must carry an unpaired outflow");
    }

    const pendingOut = {
      ...unpairedOut,
      id: "evt_transfer_out_pending",
      pairingStatus: "pending" as const,
    };
    const pendingIn = {
      ...unpairedOut,
      id: "evt_transfer_in_pending",
      type: "selfTransferIn" as const,
      pairingStatus: "pending" as const,
    };
    const withPending = [...events, pendingOut, pendingIn];

    expect(getPairCandidates(pendingOut, withPending).map((c) => c.id)).toEqual(
      ["evt_transfer_in_unpaired", "evt_transfer_in_pending"],
    );
  });
});

describe("getFiatAmountMinor", () => {
  it("signs acquisitions out and disposals in", () => {
    const events = makeDemoLedgerEvents();
    const acquisition = events.find((event) => event.type === "acquisition");
    const disposal = events.find((event) => event.type === "disposal");

    expect(acquisition && getFiatAmountMinor(acquisition)).toBe(-6_500);
    expect(disposal && getFiatAmountMinor(disposal)).toBe(5_500);
  });

  it("keeps a recorded zero as a zero", () => {
    const events = makeDemoLedgerEvents();
    const receipt = events.find((event) => event.id === "evt_receipt_unknown");
    const purchase = events.find((event) => event.type === "acquisition");

    if (purchase === undefined) {
      throw new Error("the fixture must carry a purchase");
    }

    expect(receipt && getFiatAmountMinor(receipt)).toBe(0);
    expect(getFiatAmountMinor({ ...purchase, amountMinor: 0 })).toBe(0);
  });

  it("returns null for an amount the source did not record", () => {
    const receipt = receiptWithoutAmount(makeDemoLedgerEvents());

    expect(getFiatAmountMinor(receipt)).toBeNull();
  });

  it("returns null for a transfer, whose variant carries no amount", () => {
    const events = makeDemoLedgerEvents();
    const outflow = transferAt(events, "evt_transfer_out_unpaired");
    const inflow = transferAt(events, "evt_transfer_in_unpaired");

    if (outflow === null || inflow === null) {
      throw new Error("the fixture must carry an unpaired outflow and inflow");
    }

    expect(getFiatAmountMinor(outflow)).toBeNull();
    expect(getFiatAmountMinor(inflow)).toBeNull();
  });
});

describe("isTransferWithoutRecordedCounterpart", () => {
  it("is true for a transfer without a counterpart, whether or not it was searched", () => {
    const events = makeDemoLedgerEvents();
    const unpaired = events.find(
      (event) => event.id === "evt_transfer_out_unpaired",
    );
    const paired = events.find(
      (event) => event.id === "evt_transfer_out_paired",
    );
    const pending =
      unpaired === undefined
        ? undefined
        : { ...unpaired, pairingStatus: "pending" as const };

    expect(unpaired && isTransferWithoutRecordedCounterpart(unpaired)).toBe(
      true,
    );
    expect(pending && isTransferWithoutRecordedCounterpart(pending)).toBe(true);
    expect(paired && isTransferWithoutRecordedCounterpart(paired)).toBe(false);
  });
});

describe("isSourceRemoved", () => {
  it("resolves a sourceId a stored source carries", () => {
    expect(isSourceRemoved("src_strike", makeDemoSources())).toBe(false);
  });

  it("marks a sourceId no stored source carries", () => {
    expect(isSourceRemoved("src_gone", makeDemoSources())).toBe(true);
  });

  it("marks a sourceId when the settled read found no source at all", () => {
    expect(isSourceRemoved("src_strike", [])).toBe(true);
  });

  it("marks nothing when the event recorded no source id", () => {
    expect(isSourceRemoved(null, makeDemoSources())).toBe(false);
    expect(isSourceRemoved(null, [])).toBe(false);
    expect(isSourceRemoved(null, null)).toBe(false);
  });

  it("marks nothing while the stored source set is unknown", () => {
    expect(isSourceRemoved("src_strike", null)).toBe(false);
    expect(isSourceRemoved("src_gone", null)).toBe(false);
  });

  it("marks an id the stored set does not carry, whatever labels it holds", () => {
    const sources = makeDemoSources().map((source) => ({
      ...source,
      label: "Strike",
    }));

    expect(isSourceRemoved("src_gone", sources)).toBe(true);
  });
});

describe("a grouped movement", () => {
  const grouped = () => {
    const chain = makeConsolidationChain();

    return { ...chain, ...groupMovement(chain) };
  };

  it("hides a member inflow and marks every row with its group", () => {
    const { events, group, inflows, outflows } = grouped();
    const movements = buildLedgerMovements(events, [group]);

    expect(
      movements.some((movement) => movement.event.id === inflows[0]?.id),
    ).toBe(false);
    expect(
      movements.find((movement) => movement.event.id === outflows[0]?.id)
        ?.group,
    ).toEqual(group);
    expect(
      movements.every((movement) => movement.event.id !== inflows[0]?.id),
    ).toBe(true);
  });

  it("reads a member's status as paired, which the group explains", () => {
    const { events, group, outflows } = grouped();
    const movement = buildLedgerMovements(events, [group]).find(
      (candidate) => candidate.event.id === outflows[0]?.id,
    );

    expect(movement?.event).toMatchObject({ pairedEventId: null });
    expect(movement?.pairingStatus).toBe("paired");
    expect(movement?.group).toEqual(group);
  });

  it("offers no pairing or grouping for a member", () => {
    const { events, group, outflows } = grouped();
    const outflow = outflows[0];

    expect(group.outflowEventIds).toContain(outflow?.id);
    expect(outflow && getPairCandidates(outflow, events, [group])).toEqual([]);
    expect(outflow && getGroupCandidates(outflow, events, [group])).toEqual([]);
  });

  it("offers every unclaimed transfer and a re-decidable receipt as a group candidate", () => {
    const chain = makeConsolidationChain();
    const outflow = chain.outflows[0];

    if (outflow === undefined) {
      throw new Error("the fixture must carry an outflow");
    }

    const receipt = {
      ...chain.inflows[0],
      id: "evt_receipt",
      type: "unknownBasisAcquisition" as const,
      amountMinor: null,
      basisProvenance: "unknown" as const,
      classification: null,
    };
    const valuedReceipt = {
      ...receipt,
      id: "evt_valued_receipt",
      amountMinor: 10_000,
      basisProvenance: "user" as const,
    };
    const events = [outflow, receipt, valuedReceipt];
    const candidates = getGroupCandidates(outflow, events);

    expect(candidates.map((candidate) => candidate.id)).toEqual([
      "evt_receipt",
    ]);
  });

  it("offers all six outflows of a two-receipt consolidation as group candidates", () => {
    const chain = makeConsolidationChain();
    const outflows = chain.outflows.slice(0, 6);
    const template = chain.inflows[0];

    if (template === undefined) {
      throw new Error("the fixture must carry an inflow");
    }

    const receipts = [0, 1].map((index) => ({
      ...template,
      id: `evt_consolidation_receipt_${index + 1}`,
      type: "unknownBasisAcquisition" as const,
      sats: 300_000,
      amountMinor: null,
      basisProvenance: "unknown" as const,
      classification: null,
    }));
    const events = [...outflows, ...receipts];
    const offered = new Set(
      outflows.flatMap((outflow) =>
        getGroupCandidates(outflow, events).map((candidate) => candidate.id),
      ),
    );

    expect(outflows.every((outflow) => offered.has(outflow.id))).toBe(true);
    expect(receipts.every((receipt) => offered.has(receipt.id))).toBe(true);
    expect(offered.size).toBe(outflows.length + receipts.length);
  });

  it("offers both directions, which the pair rule would refuse", () => {
    const { events, outflows } = makeConsolidationChain();
    const outflow = outflows[0];

    if (outflow === undefined) {
      throw new Error("the fixture must carry an outflow");
    }

    expect(
      getGroupCandidates(outflow, events).some(
        (candidate) => candidate.id === outflows[1]?.id,
      ),
    ).toBe(true);
    expect(
      getGroupCandidates(outflow, events).some(
        (candidate) => candidate.type === "selfTransferIn",
      ),
    ).toBe(true);
  });

  it("offers nothing for a candidate another row already pairs by id", () => {
    const { outflows, inflows } = makeConsolidationChain();
    const outflow = outflows[0];
    const open = inflows[0];

    if (outflow === undefined || open === undefined) {
      throw new Error("the fixture must carry an outflow and an inflow");
    }

    const claimed = {
      ...open,
      id: "evt_claimed_in",
      pairedEventId: outflow.id,
    };

    expect(claimed.pairingStatus).toBe("pending");
    expect(claimed.pairedEventId).not.toBeNull();
    expect(
      getGroupCandidates(outflow, [outflow, claimed, open]).map(
        (candidate) => candidate.id,
      ),
    ).toEqual([open.id]);
  });

  it("offers nothing for an unpaired row, which is never a group member", () => {
    const events = makeDemoLedgerEvents();
    const transfer = events.find(
      (event) => event.id === "evt_transfer_out_unpaired",
    );

    if (transfer === undefined) {
      throw new Error("the fixture must carry an unpaired outflow");
    }

    expect(isOpenTransfer(transfer)).toBe(false);
    expect(getGroupCandidates(transfer, events)).toEqual([]);
  });

  it("never offers a dismissed row as a group candidate", () => {
    const events = makeDemoLedgerEvents();
    const unpairedOut = transferAt(events, "evt_transfer_out_unpaired");

    if (unpairedOut?.type !== "selfTransferOut") {
      throw new Error("the fixture must carry an unpaired outflow");
    }

    const dismissedOut = {
      ...unpairedOut,
      id: "evt_transfer_out_dismissed",
      pairingStatus: "dismissed" as const,
    };
    const dismissedIn = {
      ...unpairedOut,
      id: "evt_transfer_in_dismissed",
      type: "selfTransferIn" as const,
      pairingStatus: "dismissed" as const,
    };
    const withDismissed = [...events, dismissedOut, dismissedIn];

    expect(isOpenTransfer(dismissedOut)).toBe(false);
    expect(getGroupCandidates(dismissedOut, withDismissed)).toEqual([]);
    expect(
      getGroupCandidates(unpairedOut, withDismissed).some(
        (candidate) => candidate.id === "evt_transfer_in_dismissed",
      ),
    ).toBe(false);
  });

  it("says a single counterpart cannot balance an excess pair", () => {
    const { outflow, inflow } = makeExcessPair();

    expect(balancesSingly(outflow, [inflow])).toBe(false);
  });
});

describe("residueOf", () => {
  const entries = (): ReadonlyMap<string, UnderivedSpend> =>
    new Map([
      [
        WALLET_SPEND_TXID,
        {
          txid: WALLET_SPEND_TXID,
          spentSats: 100_000,
          ownSats: 104_500,
        },
      ],
    ]);

  it("reads the two sums and the row's own fee for a spend the pass floored", () => {
    expect(residueOf(flooredOutflowEvent(), entries())).toEqual({
      spentSats: 100_000,
      ownSats: 104_500,
      feeSats: 500,
    });
  });

  it("reads the same two sums for a floored spend that has not paired", () => {
    expect(
      residueOf(flooredOutflowEvent({ pairingStatus: "pending" }), entries()),
    ).toEqual({
      spentSats: 100_000,
      ownSats: 104_500,
      feeSats: 500,
    });
  });

  it("reads nothing for an imported outflow carrying the same transaction", () => {
    const imported = flooredOutflowEvent({
      id: "strike-send-1",
      externalId: "strike-send-1",
      sourceId: "source_strike",
      sourceLabel: "Strike",
    });

    expect(residueOf(imported, entries())).toBeNull();
  });

  it("reads nothing for a wallet-spend id another wallet's writer wrote", () => {
    const sibling = flooredOutflowEvent({
      id: makeLedgerEventId(
        LEDGER_EVENT_ID_NAMESPACE.walletSpend,
        `wallet_other:${WALLET_SPEND_TXID}`,
      ),
    });

    expect(residueOf(sibling, entries())).toBeNull();
  });

  it("reads nothing when the row records no fee", () => {
    expect(
      residueOf(flooredOutflowEvent({ feeSats: null }), entries()),
    ).toBeNull();
  });

  it("reads nothing for a transaction the pass did not floor", () => {
    expect(residueOf(flooredOutflowEvent(), new Map())).toBeNull();
  });

  it("reads nothing when no event is selected", () => {
    expect(residueOf(null, entries())).toBeNull();
  });
});
