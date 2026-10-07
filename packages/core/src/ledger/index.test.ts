import { describe, expect, it } from "vitest";
import type {
  LedgerEvent,
  SelfTransferInEvent,
  SelfTransferOutEvent,
  TransferEvent,
  UnknownBasisAcquisitionEvent,
} from "../contract";
import {
  classifyLedgerReceipt,
  isTransfer,
  pairLedgerEvents,
  unpairLedgerEvent,
} from "./index";

const transferAt = (
  events: LedgerEvent[],
  id: string,
): TransferEvent | null => {
  const event = events.find((candidate) => candidate.id === id);

  return event !== undefined && isTransfer(event) ? event : null;
};

const makeTransferOut = (
  overrides: Partial<SelfTransferOutEvent> = {},
): SelfTransferOutEvent => ({
  id: "evt_1",
  type: "selfTransferOut",
  occurredAt: 0,
  updatedAt: 0,
  settlementCurrency: "EUR",
  sats: 2_500_000,
  feeSats: null,
  description: null,
  note: null,
  sourceId: null,
  sourceLabel: null,
  counterparty: null,
  externalId: null,
  txid: null,
  pairingStatus: "pending",
  pairedEventId: null,
  ...overrides,
});

const makeTransferIn = (
  overrides: Partial<SelfTransferInEvent> = {},
): SelfTransferInEvent => ({
  ...makeTransferOut(),
  type: "selfTransferIn",
  ...overrides,
});

const makeReceipt = (
  overrides: Partial<UnknownBasisAcquisitionEvent> = {},
): UnknownBasisAcquisitionEvent => ({
  id: "receipt",
  type: "unknownBasisAcquisition",
  occurredAt: 0,
  updatedAt: 0,
  settlementCurrency: "EUR",
  amountMinor: null,
  sats: 2_500_000,
  feeSats: null,
  description: null,
  note: null,
  sourceId: null,
  sourceLabel: null,
  counterparty: null,
  externalId: null,
  txid: null,
  basisProvenance: "unknown",
  classification: null,
  ...overrides,
});

describe("pairLedgerEvents", () => {
  it("links both events and stamps updatedAt", () => {
    const events = [
      makeTransferOut({ id: "out" }),
      makeTransferIn({ id: "in" }),
    ];

    const paired = pairLedgerEvents(events, "out", "in", 42);

    expect(transferAt(paired, "out")?.pairedEventId).toBe("in");
    expect(transferAt(paired, "in")?.pairedEventId).toBe("out");
    expect(paired.every((event) => event.updatedAt === 42)).toBe(true);
    expect(transferAt(paired, "out")?.pairingStatus).toBe("paired");
    expect(transferAt(paired, "in")?.pairingStatus).toBe("paired");
  });

  it("ignores an event paired with itself", () => {
    const events = [makeTransferOut({ id: "out" })];

    const paired = pairLedgerEvents(events, "out", "out", 42);

    expect(transferAt(paired, "out")?.pairedEventId).toBeNull();
    expect(transferAt(paired, "out")?.updatedAt).toBe(0);
  });

  it("refuses to pair a non-transfer event", () => {
    const events = [makeTransferOut({ id: "out" }), makeReceipt({ id: "in" })];

    const paired = pairLedgerEvents(events, "out", "in", 42);

    expect(transferAt(paired, "out")?.pairedEventId).toBeNull();
    expect(paired[1]?.updatedAt).toBe(0);
  });
});

describe("unpairLedgerEvent", () => {
  it("clears both sides of an existing pair", () => {
    const events = [
      makeTransferOut({
        id: "out",
        pairedEventId: "in",
        pairingStatus: "paired",
      }),
      makeTransferIn({
        id: "in",
        pairedEventId: "out",
        pairingStatus: "paired",
      }),
    ];

    const unpaired = unpairLedgerEvent(events, "out", 42);

    expect(
      unpaired.every(
        (event) => isTransfer(event) && event.pairedEventId === null,
      ),
    ).toBe(true);
    expect(
      unpaired.every(
        (event) => isTransfer(event) && event.pairingStatus === "unpaired",
      ),
    ).toBe(true);
    expect(unpaired.every((event) => event.updatedAt === 42)).toBe(true);
  });

  it("leaves an already unpaired event untouched", () => {
    const events = [makeTransferOut({ id: "out" })];

    const unpaired = unpairLedgerEvent(events, "out", 42);

    expect(unpaired[0]?.updatedAt).toBe(0);
  });
});

describe("classifyLedgerReceipt", () => {
  it("promotes the receipt to an acquisition with a user-supplied basis", () => {
    const event = makeReceipt({ id: "receipt" });

    const classified = classifyLedgerReceipt(event, "mining", 12_345, 42);

    expect(classified.type).toBe("acquisition");
    expect(classified.type === "acquisition" && classified.classification).toBe(
      "mining",
    );
    expect(
      classified.type === "acquisition" && classified.basisProvenance,
    ).toBe("user");
    expect(classified.type === "acquisition" && classified.amountMinor).toBe(
      12_345,
    );
    expect(classified.updatedAt).toBe(42);
  });

  it("leaves a non-receipt event unchanged", () => {
    const event = makeTransferOut({ id: "out" });

    const classified = classifyLedgerReceipt(event, "mining", 12_345, 42);

    expect(classified).toBe(event);
  });
});
