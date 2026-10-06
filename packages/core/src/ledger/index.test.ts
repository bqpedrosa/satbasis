import { describe, expect, it } from "vitest";
import type { LedgerEvent } from "../contract";
import {
  classifyLedgerReceipt,
  pairLedgerEvents,
  unpairLedgerEvent,
} from "./index";

const makeEvent = (overrides: Partial<LedgerEvent> = {}): LedgerEvent => ({
  id: "evt_1",
  createdAt: 0,
  updatedAt: 0,
  type: "selfTransferOut",
  occurredAt: 0,
  settlementCurrency: "EUR",
  amountMinor: 100_000,
  sats: 2_500_000,
  feeSats: null,
  description: null,
  note: null,
  sourceId: null,
  sourceLabel: null,
  counterparty: null,
  externalId: null,
  txid: null,
  pairedEventId: null,
  classification: null,
  basisProvenance: "recorded",
  ...overrides,
});

describe("pairLedgerEvents", () => {
  it("links both events and stamps updatedAt", () => {
    const events = [
      makeEvent({ id: "out" }),
      makeEvent({ id: "in", type: "selfTransferIn" }),
    ];

    const paired = pairLedgerEvents(events, "out", "in", 42);

    expect(paired.find((event) => event.id === "out")?.pairedEventId).toBe(
      "in",
    );
    expect(paired.find((event) => event.id === "in")?.pairedEventId).toBe(
      "out",
    );
    expect(paired.every((event) => event.updatedAt === 42)).toBe(true);
  });

  it("ignores an event paired with itself", () => {
    const events = [makeEvent({ id: "out" })];

    const paired = pairLedgerEvents(events, "out", "out", 42);

    expect(paired[0]?.pairedEventId).toBeNull();
    expect(paired[0]?.updatedAt).toBe(0);
  });
});

describe("unpairLedgerEvent", () => {
  it("clears both sides of an existing pair", () => {
    const events = [
      makeEvent({ id: "out", pairedEventId: "in" }),
      makeEvent({ id: "in", type: "selfTransferIn", pairedEventId: "out" }),
    ];

    const unpaired = unpairLedgerEvent(events, "out", 42);

    expect(unpaired.every((event) => event.pairedEventId === null)).toBe(true);
    expect(unpaired.every((event) => event.updatedAt === 42)).toBe(true);
  });

  it("leaves an already unpaired event untouched", () => {
    const events = [makeEvent({ id: "out" })];

    const unpaired = unpairLedgerEvent(events, "out", 42);

    expect(unpaired[0]?.updatedAt).toBe(0);
  });
});

describe("classifyLedgerReceipt", () => {
  it("promotes the receipt to an acquisition with a user-supplied basis", () => {
    const event = makeEvent({
      id: "receipt",
      type: "unknownBasisAcquisition",
      basisProvenance: "unknown",
    });

    const classified = classifyLedgerReceipt(event, "mining", 12_345, 42);

    expect(classified.type).toBe("acquisition");
    expect(classified.classification).toBe("mining");
    expect(classified.basisProvenance).toBe("user");
    expect(classified.amountMinor).toBe(12_345);
    expect(classified.updatedAt).toBe(42);
  });
});
