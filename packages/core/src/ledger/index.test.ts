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
  reassignLedgerEventSource,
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

describe("isTransfer", () => {
  it("accepts the transfer variants and rejects the rest", () => {
    expect(isTransfer(makeTransferOut())).toBe(true);
    expect(isTransfer(makeTransferIn())).toBe(true);
    expect(isTransfer(makeReceipt())).toBe(false);
  });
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

  it("leaves the events untouched when an id does not resolve", () => {
    const events = [
      makeTransferOut({ id: "out" }),
      makeTransferIn({ id: "in" }),
    ];

    expect(pairLedgerEvents(events, "out", "missing", 42)).toEqual(events);
    expect(pairLedgerEvents(events, "missing", "in", 42)).toEqual(events);
  });

  it("leaves a transfer outside the pair untouched", () => {
    const events = [
      makeTransferOut({ id: "out" }),
      makeTransferIn({ id: "in" }),
      makeTransferIn({ id: "other" }),
    ];

    const paired = pairLedgerEvents(events, "out", "in", 42);

    expect(transferAt(paired, "other")?.pairedEventId).toBeNull();
    expect(transferAt(paired, "other")?.updatedAt).toBe(0);
  });

  it("refuses to overwrite the link of an already paired target", () => {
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
      makeTransferIn({ id: "other" }),
    ];

    const paired = pairLedgerEvents(events, "out", "other", 42);

    expect(transferAt(paired, "out")?.pairedEventId).toBe("in");
    expect(transferAt(paired, "in")?.pairedEventId).toBe("out");
    expect(transferAt(paired, "other")?.pairedEventId).toBeNull();
    expect(paired.every((event) => event.updatedAt === 0)).toBe(true);
  });

  it("refuses to link to an already paired counterpart", () => {
    const events = [
      makeTransferOut({ id: "out" }),
      makeTransferIn({
        id: "in",
        pairedEventId: "peer",
        pairingStatus: "paired",
      }),
      makeTransferOut({
        id: "peer",
        pairedEventId: "in",
        pairingStatus: "paired",
      }),
    ];

    const paired = pairLedgerEvents(events, "out", "in", 42);

    expect(transferAt(paired, "out")?.pairedEventId).toBeNull();
    expect(transferAt(paired, "in")?.pairedEventId).toBe("peer");
    expect(transferAt(paired, "peer")?.pairedEventId).toBe("in");
    expect(paired.every((event) => event.updatedAt === 0)).toBe(true);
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

  it("leaves a transfer outside the pair untouched", () => {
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
      makeTransferIn({ id: "other" }),
    ];

    const unpaired = unpairLedgerEvent(events, "out", 42);

    expect(transferAt(unpaired, "other")?.pairingStatus).toBe("pending");
    expect(transferAt(unpaired, "other")?.updatedAt).toBe(0);
  });

  it("leaves the events untouched when the event does not resolve", () => {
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

    expect(unpairLedgerEvent(events, "missing", 42)).toEqual(events);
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

describe("reassignLedgerEventSource", () => {
  const source = {
    id: "src_cold",
    createdAt: 1,
    updatedAt: 1,
    kind: "wallet" as const,
    label: "Cold storage",
    status: "active" as const,
    lastSyncedAt: null,
    lastError: null,
  };

  it("writes the id and the label from the one stored source row", () => {
    const event = makeReceipt({
      id: "receipt",
      sourceId: "src_strike",
      sourceLabel: "Strike",
    });

    const reassigned = reassignLedgerEventSource(event, source, 42);

    expect(reassigned.sourceId).toBe("src_cold");
    expect(reassigned.sourceLabel).toBe("Cold storage");
    expect(reassigned.updatedAt).toBe(42);
  });

  it("keeps the event's id, external id and pairing fields", () => {
    const event = makeTransferOut({
      id: "out",
      externalId: "strike_withdrawal_1",
      pairingStatus: "paired",
      pairedEventId: "in",
    });

    const reassigned = reassignLedgerEventSource(event, source, 42);

    expect(reassigned.id).toBe("out");
    expect(reassigned.externalId).toBe("strike_withdrawal_1");
    expect(transferAt([reassigned], "out")?.pairingStatus).toBe("paired");
    expect(transferAt([reassigned], "out")?.pairedEventId).toBe("in");
  });
});
