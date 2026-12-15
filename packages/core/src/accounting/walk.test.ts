import { describe, expect, it } from "vitest";
import type { SelfTransferInEvent, SelfTransferOutEvent } from "../contract";
import type { TransferGroup } from "../ledger";
import {
  makeAcquisition,
  makeInflow,
  makeOutflow,
} from "../test/ledger-events";
import { opensNullBasisLot } from "./walk";

const groupOf = (): TransferGroup => ({
  id: "grp_1",
  createdAt: 1_000,
  updatedAt: 1_000,
  outflowEventIds: ["evt_out"],
  inflowEventIds: ["evt_in"],
  redecidedInflowIds: [],
});

const groupMembers = (
  inflowSats = 1_000,
): [SelfTransferOutEvent, SelfTransferInEvent] => [
  makeOutflow({
    id: "evt_out",
    sats: 1_000,
    pairingStatus: "paired",
    pairedEventId: null,
  }),
  makeInflow({
    id: "evt_in",
    sats: inflowSats,
    pairingStatus: "paired",
    pairedEventId: null,
  }),
];

describe("opensNullBasisLot", () => {
  it("is false for a validly paired inflow", () => {
    const inflow = makeInflow({
      pairingStatus: "paired",
      pairedEventId: "evt_out",
    });
    const outflow = makeOutflow({
      pairingStatus: "paired",
      pairedEventId: "evt_in",
    });

    expect(opensNullBasisLot(inflow, [inflow, outflow], [])).toBe(false);
  });

  it("is true for a paired inflow with a null link", () => {
    const inflow = makeInflow({ pairingStatus: "paired", pairedEventId: null });

    expect(opensNullBasisLot(inflow, [inflow], [])).toBe(true);
  });

  it("is true for a paired inflow whose counterpart is absent", () => {
    const inflow = makeInflow({
      pairingStatus: "paired",
      pairedEventId: "evt_missing",
    });

    expect(opensNullBasisLot(inflow, [inflow], [])).toBe(true);
  });

  it("is true for a paired inflow whose counterpart is not a transfer", () => {
    const inflow = makeInflow({
      pairingStatus: "paired",
      pairedEventId: "evt_buy",
    });
    const acquisition = makeAcquisition({ id: "evt_buy" });

    expect(opensNullBasisLot(inflow, [inflow, acquisition], [])).toBe(true);
  });

  it("is true for a paired inflow whose counterpart is not paired", () => {
    const inflow = makeInflow({
      pairingStatus: "paired",
      pairedEventId: "evt_out",
    });
    const outflow = makeOutflow({
      pairingStatus: "pending",
      pairedEventId: "evt_in",
    });

    expect(opensNullBasisLot(inflow, [inflow, outflow], [])).toBe(true);
  });

  it("is true for a paired inflow whose counterpart does not link back", () => {
    const inflow = makeInflow({
      pairingStatus: "paired",
      pairedEventId: "evt_out",
    });
    const outflow = makeOutflow({
      pairingStatus: "paired",
      pairedEventId: "evt_elsewhere",
    });

    expect(opensNullBasisLot(inflow, [inflow, outflow], [])).toBe(true);
  });

  it("is true for a paired inflow whose counterpart is the same type", () => {
    const inflow = makeInflow({
      pairingStatus: "paired",
      pairedEventId: "evt_other_in",
    });
    const otherInflow = makeInflow({
      id: "evt_other_in",
      pairingStatus: "paired",
      pairedEventId: "evt_in",
    });

    expect(opensNullBasisLot(inflow, [inflow, otherInflow], [])).toBe(true);
  });

  it("is true for pending, unpaired and dismissed inflows", () => {
    const pending = makeInflow({ pairingStatus: "pending" });
    const unpaired = makeInflow({
      id: "evt_unpaired",
      pairingStatus: "unpaired",
    });
    const dismissed = makeInflow({
      id: "evt_dismissed",
      pairingStatus: "dismissed",
    });

    expect(opensNullBasisLot(pending, [pending], [])).toBe(true);
    expect(opensNullBasisLot(unpaired, [unpaired], [])).toBe(true);
    expect(opensNullBasisLot(dismissed, [dismissed], [])).toBe(true);
  });

  it("is false for an applicable group member", () => {
    const [outflow, inflow] = groupMembers();

    expect(opensNullBasisLot(inflow, [outflow, inflow], [groupOf()])).toBe(
      false,
    );
  });

  it("is true when a stored group is not applicable", () => {
    const [outflow, inflow] = groupMembers(2_000);

    expect(opensNullBasisLot(inflow, [outflow, inflow], [groupOf()])).toBe(
      true,
    );
  });

  it("is false for every non-selfTransferIn event", () => {
    const outflow = makeOutflow({ pairingStatus: "pending" });
    const acquisition = makeAcquisition({});

    expect(opensNullBasisLot(outflow, [outflow], [])).toBe(false);
    expect(opensNullBasisLot(acquisition, [acquisition], [])).toBe(false);
  });
});
