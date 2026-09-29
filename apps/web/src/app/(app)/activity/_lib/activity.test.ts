import { describe, expect, it } from "vitest";
import { makeDemoLedgerEvents } from "@/mocks";
import {
  buildLedgerMovements,
  getFiatAmountMinor,
  getPairCandidates,
  isUnpairedTransfer,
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

  it("returns nothing for a non-transfer event", () => {
    const events = makeDemoLedgerEvents();
    const acquisition = events.find((event) => event.type === "acquisition");

    expect(acquisition && getPairCandidates(acquisition, events)).toEqual([]);
  });
});

describe("getFiatAmountMinor", () => {
  it("signs acquisitions out and disposals in", () => {
    const events = makeDemoLedgerEvents();
    const acquisition = events.find((event) => event.type === "acquisition");
    const disposal = events.find((event) => event.type === "disposal");

    expect(acquisition && getFiatAmountMinor(acquisition)).toBe(-6_500);
    expect(disposal && getFiatAmountMinor(disposal)).toBe(6_200);
  });

  it("returns null when there is no fiat amount", () => {
    const events = makeDemoLedgerEvents();
    const transfer = events.find((event) => event.type === "selfTransferOut");

    expect(transfer && getFiatAmountMinor(transfer)).toBeNull();
  });
});

describe("isUnpairedTransfer", () => {
  it("is true only for a transfer without a counterpart", () => {
    const events = makeDemoLedgerEvents();
    const unpaired = events.find(
      (event) => event.id === "evt_transfer_out_unpaired",
    );
    const paired = events.find(
      (event) => event.id === "evt_transfer_out_paired",
    );

    expect(unpaired && isUnpairedTransfer(unpaired)).toBe(true);
    expect(paired && isUnpairedTransfer(paired)).toBe(false);
  });
});
