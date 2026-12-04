import { describe, expect, it } from "vitest";
import { redecideReceiptForGroup } from "../chain-state";
import type {
  AcquisitionEvent,
  DisposalEvent,
  LedgerEvent,
  SelfTransferInEvent,
  SelfTransferOutEvent,
  TransferEvent,
  UnknownBasisAcquisitionEvent,
} from "../contract";
import {
  classifyLedgerReceipt,
  declareLedgerDisposal,
  isTransfer,
  pairLedgerEvents,
  reassignLedgerEventSource,
  setLedgerEventText,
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

  it("pairs a dismissed transfer again", () => {
    const out = makeTransferOut({
      id: "out",
      pairingStatus: "dismissed",
      pairedEventId: null,
    });
    const inbound = makeTransferIn({
      id: "in",
      pairingStatus: "dismissed",
      pairedEventId: null,
    });

    const paired = pairLedgerEvents([out, inbound], "out", "in", 42);

    expect(transferAt(paired, "out")).toEqual({
      ...out,
      pairingStatus: "paired",
      pairedEventId: "in",
      updatedAt: 42,
    });
    expect(transferAt(paired, "in")).toEqual({
      ...inbound,
      pairingStatus: "paired",
      pairedEventId: "out",
      updatedAt: 42,
    });
  });

  it("reverses a declared disposal by pairing the row", () => {
    const events = [
      makeTransferOut({ id: "out", pairingStatus: "disposed" }),
      makeTransferIn({ id: "in" }),
    ];

    const paired = pairLedgerEvents(events, "out", "in", 42);

    expect(transferAt(paired, "out")?.pairingStatus).toBe("paired");
    expect(transferAt(paired, "out")?.pairedEventId).toBe("in");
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
    const out = makeTransferOut({
      id: "out",
      pairedEventId: "in",
      pairingStatus: "paired",
    });
    const inbound = makeTransferIn({
      id: "in",
      pairedEventId: "out",
      pairingStatus: "paired",
    });

    const dismissed = unpairLedgerEvent([out, inbound], "out", 42);

    expect(dismissed).toEqual([
      {
        ...out,
        pairingStatus: "dismissed",
        pairedEventId: null,
        updatedAt: 42,
      },
      {
        ...inbound,
        pairingStatus: "dismissed",
        pairedEventId: null,
        updatedAt: 42,
      },
    ]);
  });

  it("refuses an unpaired, a dismissed, or a group-member target", () => {
    const unpairedRow = makeTransferOut({
      id: "unpaired",
      pairingStatus: "unpaired",
    });
    const dismissedRow = makeTransferOut({
      id: "dismissed",
      pairingStatus: "dismissed",
    });
    const groupMember = makeTransferOut({
      id: "grouped",
      pairingStatus: "paired",
      pairedEventId: null,
    });
    const events = [unpairedRow, dismissedRow, groupMember];

    expect(unpairLedgerEvent(events, "unpaired", 42)).toEqual(events);
    expect(unpairLedgerEvent(events, "dismissed", 42)).toEqual(events);
    expect(unpairLedgerEvent(events, "grouped", 42)).toEqual(events);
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

describe("declareLedgerDisposal", () => {
  it("declares a disposal on a pending outflow and refuses every other subject", () => {
    const events = [
      makeTransferOut({ id: "out" }),
      makeTransferOut({
        id: "paired_out",
        pairedEventId: "peer",
        pairingStatus: "paired",
      }),
      makeTransferOut({ id: "group_member", pairingStatus: "paired" }),
      makeTransferOut({ id: "unpaired_out", pairingStatus: "unpaired" }),
      makeTransferIn({ id: "pending_in" }),
      makeReceipt({ id: "receipt" }),
    ];
    const before = structuredClone(events);

    const declared = declareLedgerDisposal(events, "out", 42);

    expect(transferAt(declared, "out")?.pairingStatus).toBe("disposed");
    expect(transferAt(declared, "out")?.pairedEventId).toBeNull();
    expect(transferAt(declared, "out")?.updatedAt).toBe(42);
    expect(declared.filter((event) => event.id !== "out")).toEqual(
      events.filter((event) => event.id !== "out"),
    );
    expect(events).toEqual(before);

    for (const id of [
      "paired_out",
      "group_member",
      "unpaired_out",
      "pending_in",
      "receipt",
      "missing",
    ]) {
      expect(declareLedgerDisposal(events, id, 42)).toEqual(events);
    }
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

const makeAcquisition = (
  overrides: Partial<AcquisitionEvent> = {},
): AcquisitionEvent => ({
  id: "buy",
  type: "acquisition",
  occurredAt: 0,
  updatedAt: 0,
  settlementCurrency: "EUR",
  amountMinor: 12_345,
  sats: 2_500_000,
  feeSats: null,
  description: null,
  note: null,
  sourceId: null,
  sourceLabel: null,
  counterparty: null,
  externalId: null,
  txid: null,
  basisProvenance: "recorded",
  classification: "salary",
  ...overrides,
});

const makeDisposal = (
  overrides: Partial<DisposalEvent> = {},
): DisposalEvent => ({
  id: "sale",
  type: "disposal",
  occurredAt: 0,
  updatedAt: 0,
  settlementCurrency: "EUR",
  amountMinor: 5_000,
  sats: 1_000_000,
  feeSats: 120,
  description: null,
  note: null,
  sourceId: null,
  sourceLabel: null,
  counterparty: null,
  externalId: null,
  txid: null,
  basisProvenance: "recorded",
  ...overrides,
});

const withoutText = (event: LedgerEvent) => {
  const { note, counterparty, ...rest } = event;

  return rest;
};

describe("setLedgerEventText", () => {
  const eachVariant: [string, LedgerEvent][] = [
    ["acquisition", makeAcquisition()],
    ["disposal", makeDisposal()],
    ["selfTransferOut", makeTransferOut()],
    ["selfTransferIn", makeTransferIn()],
    ["unknownBasisAcquisition", makeReceipt()],
  ];

  it.each(eachVariant)(
    "writes both base fields on a %s event",
    (_type, event) => {
      const { event: updated, changed } = setLedgerEventText(event, {
        note: "rent",
        counterparty: "Ana",
      });

      expect(changed).toBe(true);
      expect(updated.note).toBe("rent");
      expect(updated.counterparty).toBe("Ana");
    },
  );

  it.each(eachVariant)(
    "leaves every other field of a %s event untouched",
    (_type, event) => {
      const { event: updated } = setLedgerEventText(event, {
        note: "rent",
        counterparty: "Ana",
      });

      expect(withoutText(updated)).toEqual(withoutText(event));
    },
  );

  it("trims a padded value and maps an empty one to null", () => {
    const event = makeTransferOut({ note: "old", counterparty: "old" });

    const { event: padded } = setLedgerEventText(event, {
      note: "  rent  ",
      counterparty: " Ana ",
    });
    const { event: emptied } = setLedgerEventText(padded, {
      note: "",
      counterparty: "   ",
    });

    expect(padded.note).toBe("rent");
    expect(padded.counterparty).toBe("Ana");
    expect(emptied.note).toBeNull();
    expect(emptied.counterparty).toBeNull();
  });

  it("reports no change and the stored row when both values already match", () => {
    const event = makeTransferOut({ note: "rent", counterparty: "Ana" });

    const outcome = setLedgerEventText(event, {
      note: "  rent ",
      counterparty: "Ana",
    });

    expect(outcome.changed).toBe(false);
    expect(outcome.event).toBe(event);
  });

  it("reports a change when only one field differs", () => {
    const event = makeTransferOut({ note: "rent", counterparty: "Ana" });

    const outcome = setLedgerEventText(event, {
      note: "rent",
      counterparty: "Bruno",
    });

    expect(outcome.changed).toBe(true);
    expect(outcome.event.counterparty).toBe("Bruno");
    expect(outcome.event.note).toBe("rent");
  });

  it("replaces the stored value on a second write", () => {
    const event = makeTransferOut();
    const { event: first } = setLedgerEventText(event, {
      note: "rent",
      counterparty: "Ana",
    });

    const { event: second } = setLedgerEventText(first, {
      note: "council tax",
      counterparty: "Bruno",
    });

    expect(second.note).toBe("council tax");
    expect(second.counterparty).toBe("Bruno");
  });

  it("carries a written note and counterparty into a re-decided receipt", () => {
    const receipt = makeReceipt({ id: "receipt" });
    const { event: written } = setLedgerEventText(receipt, {
      note: "rent",
      counterparty: "Ana",
    });

    const redecided =
      written.type === "unknownBasisAcquisition"
        ? redecideReceiptForGroup(written, 42)
        : null;

    expect(redecided?.note).toBe("rent");
    expect(redecided?.counterparty).toBe("Ana");
  });
});
