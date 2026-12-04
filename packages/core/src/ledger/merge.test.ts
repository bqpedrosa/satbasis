import { describe, expect, it } from "vitest";
import type {
  AcquisitionEvent,
  DisposalEvent,
  SelfTransferInEvent,
  SelfTransferOutEvent,
  UnknownBasisAcquisitionEvent,
} from "../contract";
import { STRIKE_CSV_INFLOWS } from "../fixtures";
import { parseStrikeCsv } from "../strike-csv";
import { mergeImportedEvent, mergeImportedEvents } from "./merge";

const makeAcquisition = (
  overrides: Partial<AcquisitionEvent> = {},
): AcquisitionEvent => ({
  id: "evt_1",
  type: "acquisition",
  occurredAt: 1_700_000_000_000,
  updatedAt: 1_700_000_000_000,
  settlementCurrency: "EUR",
  sats: 1_000_000,
  feeSats: null,
  description: "Via an on-chain transaction",
  note: null,
  sourceId: "src_1",
  sourceLabel: "Strike",
  counterparty: null,
  externalId: "tx_1",
  txid: null,
  amountMinor: 10_000,
  basisProvenance: "recorded",
  classification: null,
  ...overrides,
});

const makeTransferOut = (
  overrides: Partial<SelfTransferOutEvent> = {},
): SelfTransferOutEvent => ({
  id: "evt_out",
  type: "selfTransferOut",
  occurredAt: 1_700_000_000_000,
  updatedAt: 1_700_000_000_000,
  settlementCurrency: "EUR",
  sats: 2_500_000,
  feeSats: 250,
  description: null,
  note: null,
  sourceId: "src_1",
  sourceLabel: "Strike",
  counterparty: null,
  externalId: "tx_out",
  txid: "hash_out",
  pairingStatus: "pending",
  pairedEventId: null,
  ...overrides,
});

const makeTransferIn = (
  overrides: Partial<SelfTransferInEvent> = {},
): SelfTransferInEvent => ({
  id: "evt_in",
  type: "selfTransferIn",
  occurredAt: 1_700_000_000_000,
  updatedAt: 1_700_000_000_000,
  settlementCurrency: "EUR",
  sats: 2_499_750,
  feeSats: null,
  description: null,
  note: null,
  sourceId: "wallet_1",
  sourceLabel: "Coldcard",
  counterparty: null,
  externalId: "tx_in",
  txid: "hash_in",
  pairingStatus: "pending",
  pairedEventId: null,
  ...overrides,
});

const makeDisposal = (
  overrides: Partial<DisposalEvent> = {},
): DisposalEvent => ({
  id: "evt_disposal",
  type: "disposal",
  occurredAt: 1_700_000_000_000,
  updatedAt: 1_700_000_000_000,
  settlementCurrency: "EUR",
  sats: 500_000,
  feeSats: null,
  description: null,
  note: null,
  sourceId: "src_1",
  sourceLabel: "Strike",
  counterparty: null,
  externalId: "tx_disposal",
  txid: null,
  amountMinor: 8_000,
  basisProvenance: "recorded",
  ...overrides,
});

const makeReceipt = (
  overrides: Partial<UnknownBasisAcquisitionEvent> = {},
): UnknownBasisAcquisitionEvent => ({
  id: "evt_receipt",
  type: "unknownBasisAcquisition",
  occurredAt: 1_700_000_000_000,
  updatedAt: 1_700_000_000_000,
  settlementCurrency: "EUR",
  sats: 750_000,
  feeSats: null,
  description: null,
  note: null,
  sourceId: null,
  sourceLabel: null,
  counterparty: null,
  externalId: null,
  txid: null,
  amountMinor: 5_000,
  basisProvenance: "estimated",
  classification: null,
  ...overrides,
});

describe("mergeImportedEvent", () => {
  it("takes a changed source-owned field and stamps updatedAt", () => {
    const stored = makeAcquisition({ amountMinor: 10_000, updatedAt: 1 });
    const incoming = makeAcquisition({ amountMinor: 10_050 });

    const outcome = mergeImportedEvent(stored, incoming, 42);

    expect(outcome.changed).toBe(true);
    expect(
      outcome.event.type === "acquisition" && outcome.event.amountMinor,
    ).toBe(10_050);
    expect(outcome.event.updatedAt).toBe(42);
  });

  it("returns the stored event untouched when nothing changed", () => {
    const stored = makeAcquisition({ updatedAt: 1 });
    const incoming = makeAcquisition({ updatedAt: 9 });

    const outcome = mergeImportedEvent(stored, incoming, 42);

    expect(outcome.changed).toBe(false);
    expect(outcome.event).toBe(stored);
    expect(outcome.event.updatedAt).toBe(1);
  });

  it("preserves a manual pairing when the source re-sends the pending row", () => {
    const stored = makeTransferOut({
      pairingStatus: "paired",
      pairedEventId: "evt_in",
    });
    const incoming = makeTransferOut({
      pairingStatus: "pending",
      pairedEventId: null,
    });

    const outcome = mergeImportedEvent(stored, incoming, 42);

    expect(outcome.changed).toBe(false);
    expect(
      outcome.event.type === "selfTransferOut" && outcome.event.pairingStatus,
    ).toBe("paired");
    expect(
      outcome.event.type === "selfTransferOut" && outcome.event.pairedEventId,
    ).toBe("evt_in");
  });

  it("keeps a stored dismissed status and its cleared link through a re-import", () => {
    const stored = makeTransferOut({
      pairingStatus: "dismissed",
      pairedEventId: null,
    });
    const incoming = makeTransferOut({ description: "From the statement" });

    const result = mergeImportedEvents([stored], [incoming], 42);
    const merged = result.events[0];

    expect(result.updated).toBe(1);
    expect(merged?.description).toBe("From the statement");
    expect(merged?.type === "selfTransferOut" && merged.pairingStatus).toBe(
      "dismissed",
    );
    expect(
      merged?.type === "selfTransferOut" && merged.pairedEventId,
    ).toBeNull();
  });

  it("keeps a declaration when the source re-sends the pending row", () => {
    const stored = makeTransferOut({ pairingStatus: "disposed" });
    const incoming = makeTransferOut({
      pairingStatus: "pending",
      pairedEventId: null,
    });

    const outcome = mergeImportedEvent(stored, incoming, 42);

    expect(outcome.changed).toBe(false);
    expect(
      outcome.event.type === "selfTransferOut" && outcome.event.pairingStatus,
    ).toBe("disposed");
    expect(
      outcome.event.type === "selfTransferOut" && outcome.event.pairedEventId,
    ).toBeNull();
  });

  it("keeps a declaration while a source-owned field updates", () => {
    const stored = makeTransferOut({
      pairingStatus: "disposed",
      description: null,
    });
    const incoming = makeTransferOut({
      pairingStatus: "pending",
      description: "Sent to Alice",
    });

    const outcome = mergeImportedEvent(stored, incoming, 42);

    expect(outcome.changed).toBe(true);
    expect(outcome.event.description).toBe("Sent to Alice");
    expect(
      outcome.event.type === "selfTransferOut" && outcome.event.pairingStatus,
    ).toBe("disposed");
    expect(
      outcome.event.type === "selfTransferOut" && outcome.event.pairedEventId,
    ).toBeNull();
  });

  it("does not erase a stored description with an incoming null", () => {
    const stored = makeAcquisition({ description: "From Banking Circle" });
    const incoming = makeAcquisition({ description: null });

    const outcome = mergeImportedEvent(stored, incoming, 42);

    expect(outcome.event.description).toBe("From Banking Circle");
  });

  it("does not clear a stored external id, fee or txid with an incoming null", () => {
    const stored = makeAcquisition({
      externalId: "tx_a",
      feeSats: 250,
      txid: "hash_a",
    });
    const incoming = makeAcquisition({
      externalId: null,
      feeSats: null,
      txid: null,
    });

    const outcome = mergeImportedEvent(stored, incoming, 42);

    expect(outcome.changed).toBe(false);
    expect(outcome.event.externalId).toBe("tx_a");
    expect(outcome.event.feeSats).toBe(250);
    expect(outcome.event.txid).toBe("hash_a");
  });

  it("takes an incoming nullable source-owned value when it carries one", () => {
    const stored = makeAcquisition({
      externalId: "tx_a",
      feeSats: null,
      description: null,
      txid: null,
    });
    const incoming = makeAcquisition({
      externalId: "tx_b",
      feeSats: 300,
      description: "From Banking Circle",
      txid: "hash_b",
    });

    const outcome = mergeImportedEvent(stored, incoming, 42);

    expect(outcome.changed).toBe(true);
    expect(outcome.event.externalId).toBe("tx_b");
    expect(outcome.event.feeSats).toBe(300);
    expect(outcome.event.description).toBe("From Banking Circle");
    expect(outcome.event.txid).toBe("hash_b");
    expect(outcome.event.updatedAt).toBe(42);
  });

  it("never reads a local-owned note or basis from the incoming event", () => {
    const stored = makeAcquisition({
      note: "bought at the top",
      basisProvenance: "user",
    });
    const incoming = makeAcquisition({
      note: "from the statement",
      basisProvenance: "recorded",
    });

    const outcome = mergeImportedEvent(stored, incoming, 42);

    expect(outcome.changed).toBe(false);
    expect(outcome.event.note).toBe("bought at the top");
    expect(
      outcome.event.type === "acquisition" && outcome.event.basisProvenance,
    ).toBe("user");
  });

  it("keeps the stored source pair when the incoming row names another account", () => {
    const stored = makeAcquisition({
      sourceId: "src_strike",
      sourceLabel: "Strike",
    });
    const incoming = makeAcquisition({
      sourceId: "src_other",
      sourceLabel: "Other",
    });

    const outcome = mergeImportedEvent(stored, incoming, 42);

    expect(outcome.changed).toBe(false);
    expect(outcome.event.sourceId).toBe("src_strike");
    expect(outcome.event.sourceLabel).toBe("Strike");
  });

  it("keeps the stored source pair when the incoming row omits it", () => {
    const stored = makeAcquisition({
      sourceId: "src_strike",
      sourceLabel: "Strike",
    });
    const incoming = makeAcquisition({ sourceId: null, sourceLabel: null });

    const outcome = mergeImportedEvent(stored, incoming, 42);

    expect(outcome.changed).toBe(false);
    expect(outcome.event.sourceId).toBe("src_strike");
    expect(outcome.event.sourceLabel).toBe("Strike");
  });

  it("keeps the stored source pair while a source-owned field updates", () => {
    const stored = makeAcquisition({
      sourceId: "src_strike",
      sourceLabel: "Strike",
      amountMinor: 10_000,
    });
    const incoming = makeAcquisition({
      sourceId: "src_other",
      sourceLabel: "Other",
      amountMinor: 10_050,
    });

    const outcome = mergeImportedEvent(stored, incoming, 42);

    expect(outcome.changed).toBe(true);
    expect(
      outcome.event.type === "acquisition" && outcome.event.amountMinor,
    ).toBe(10_050);
    expect(outcome.event.sourceId).toBe("src_strike");
    expect(outcome.event.sourceLabel).toBe("Strike");
  });

  it("leaves the stored event when the incoming type differs", () => {
    const stored = makeTransferOut();
    const incoming = makeAcquisition({ id: "evt_out" });

    const outcome = mergeImportedEvent(stored, incoming, 42);

    expect(outcome.changed).toBe(false);
    expect(outcome.event).toBe(stored);
  });

  it("leaves an unchanged disposal untouched", () => {
    const stored = makeDisposal({ updatedAt: 1 });
    const incoming = makeDisposal({ updatedAt: 9 });

    const outcome = mergeImportedEvent(stored, incoming, 42);

    expect(outcome.changed).toBe(false);
    expect(outcome.event).toBe(stored);
  });

  it("leaves an unchanged selfTransferIn untouched", () => {
    const stored = makeTransferIn({ updatedAt: 1 });
    const incoming = makeTransferIn({ updatedAt: 9 });

    const outcome = mergeImportedEvent(stored, incoming, 42);

    expect(outcome.changed).toBe(false);
    expect(outcome.event).toBe(stored);
  });

  it("merges a disposal amount and keeps the local basis provenance", () => {
    const stored = makeDisposal({
      amountMinor: 8_000,
      basisProvenance: "user",
    });
    const incoming = makeDisposal({
      amountMinor: 8_100,
      basisProvenance: "recorded",
    });

    const outcome = mergeImportedEvent(stored, incoming, 42);

    expect(outcome.changed).toBe(true);
    expect(outcome.event.type === "disposal" && outcome.event.amountMinor).toBe(
      8_100,
    );
    expect(
      outcome.event.type === "disposal" && outcome.event.basisProvenance,
    ).toBe("user");
  });

  it("keeps a stored receipt value when the incoming amount is null", () => {
    const stored = makeReceipt({ amountMinor: 5_000, classification: "gift" });
    const incoming = makeReceipt({ amountMinor: null, classification: null });

    const outcome = mergeImportedEvent(stored, incoming, 42);

    expect(outcome.changed).toBe(false);
    expect(outcome.event).toBe(stored);
    expect(
      outcome.event.type === "unknownBasisAcquisition" &&
        outcome.event.classification,
    ).toBe("gift");
  });

  it("takes an incoming receipt value when it carries one", () => {
    const stored = makeReceipt({ amountMinor: null });
    const incoming = makeReceipt({ amountMinor: 7_500 });

    const outcome = mergeImportedEvent(stored, incoming, 42);

    expect(outcome.changed).toBe(true);
    expect(
      outcome.event.type === "unknownBasisAcquisition" &&
        outcome.event.amountMinor,
    ).toBe(7_500);
  });

  it("merges a selfTransferIn without clearing the pairing", () => {
    const stored = makeTransferIn({
      sats: 2_400_000,
      pairingStatus: "paired",
      pairedEventId: "evt_out",
    });
    const incoming = makeTransferIn({
      sats: 2_499_750,
      pairingStatus: "pending",
      pairedEventId: null,
    });

    const outcome = mergeImportedEvent(stored, incoming, 42);

    expect(outcome.event.type === "selfTransferIn" && outcome.event.sats).toBe(
      2_499_750,
    );
    expect(
      outcome.event.type === "selfTransferIn" && outcome.event.pairingStatus,
    ).toBe("paired");
    expect(outcome.event.updatedAt).toBe(42);
  });
});

describe("mergeImportedEvents", () => {
  it("enriches rather than duplicates when a source-owned field changes", () => {
    const stored = [makeAcquisition({ amountMinor: 10_000, updatedAt: 1 })];
    const incoming = [makeAcquisition({ amountMinor: 10_050 })];

    const result = mergeImportedEvents(stored, incoming, 42);

    expect(result.events).toHaveLength(1);
    expect(result.imported).toBe(0);
    expect(result.updated).toBe(1);
    expect(result.duplicated).toBe(0);
    expect(result.events[0]?.updatedAt).toBe(42);
    expect(
      result.events[0]?.type === "acquisition" && result.events[0].amountMinor,
    ).toBe(10_050);
  });

  it("counts an unchanged re-import as duplicated and leaves the row untouched", () => {
    const stored = [makeAcquisition()];

    const result = mergeImportedEvents(
      stored,
      [makeAcquisition({ updatedAt: 9 })],
      42,
    );

    expect(result.duplicated).toBe(1);
    expect(result.updated).toBe(0);
    expect(result.events[0]).toBe(stored[0]);
  });

  it("C4 — writes no event for an id a tombstone holds and counts it skipped, in no other count", () => {
    const stored = [makeAcquisition({ id: "evt_kept" })];

    const result = mergeImportedEvents(
      stored,
      [
        makeAcquisition({ id: "evt_kept" }),
        makeAcquisition({ id: "evt_deleted", externalId: "tx_deleted" }),
      ],
      42,
      ["evt_deleted"],
    );

    expect(result.skipped).toBe(1);
    expect(result.imported).toBe(0);
    expect(result.updated).toBe(0);
    expect(result.duplicated).toBe(1);
    expect(result.events.map((event) => event.id)).toEqual(["evt_kept"]);
  });

  it("C4 — merges every other incoming row exactly as before a tombstone existed", () => {
    const stored = [makeAcquisition({ id: "evt_kept", description: null })];
    const incoming = [
      makeAcquisition({ id: "evt_kept", description: "replaced" }),
      makeAcquisition({ id: "evt_new", externalId: "tx_new" }),
    ];

    const withTombstones = mergeImportedEvents(stored, incoming, 42, [
      "evt_absent",
    ]);
    const withoutTombstones = mergeImportedEvents(stored, incoming, 42);

    expect(withTombstones).toEqual(withoutTombstones);
    expect(withTombstones.skipped).toBe(withoutTombstones.skipped);
    expect(withTombstones.updated).toBe(1);
    expect(withTombstones.imported).toBe(1);
  });

  it("appends a new event and counts it imported", () => {
    const result = mergeImportedEvents(
      [],
      [
        makeAcquisition({ id: "evt_a", externalId: "tx_a" }),
        makeAcquisition({ id: "evt_b", externalId: "tx_b" }),
      ],
      42,
    );

    expect(result.events).toHaveLength(2);
    expect(result.imported).toBe(2);
    expect(result.updated).toBe(0);
    expect(result.duplicated).toBe(0);
  });

  it("keeps two events with distinct external ids and identical content", () => {
    const result = mergeImportedEvents(
      [],
      [
        makeAcquisition({ id: "evt_a", externalId: "tx_a" }),
        makeAcquisition({ id: "evt_b", externalId: "tx_b" }),
      ],
      42,
    );

    expect(result.events.map((event) => event.id)).toEqual(["evt_a", "evt_b"]);
  });

  it("updates a transfer whose source-owned field changed while keeping the pairing", () => {
    const stored = [
      makeTransferOut({
        sats: 2_500_000,
        pairingStatus: "paired",
        pairedEventId: "evt_in",
      }),
    ];
    const incoming = [makeTransferOut({ sats: 2_600_000 })];

    const result = mergeImportedEvents(stored, incoming, 42);

    expect(result.updated).toBe(1);
    expect(result.events[0]?.sats).toBe(2_600_000);
    expect(result.events[0]?.updatedAt).toBe(42);
    expect(
      result.events[0]?.type === "selfTransferOut" &&
        result.events[0].pairingStatus,
    ).toBe("paired");
  });
});

const INFLOW_NOW = Date.UTC(2026, 9, 1);
const INFLOW_OPTIONS = {
  fileName: "inflows.csv",
  sourceId: "src_strike_csv",
  sourceLabel: "Strike CSV export",
  now: INFLOW_NOW,
} as const;

describe("mergeImportedEvents over the synthetic inflow rows", () => {
  it("counts a second parse of the same inflow rows as duplicates", () => {
    const parsed = parseStrikeCsv(STRIKE_CSV_INFLOWS, INFLOW_OPTIONS);
    const first = mergeImportedEvents([], parsed.events, INFLOW_NOW);
    const second = mergeImportedEvents(
      first.events,
      parsed.events,
      INFLOW_NOW + 1,
    );

    expect(first.imported).toBe(3);
    expect(second).toEqual({
      events: first.events,
      imported: 0,
      updated: 0,
      duplicated: 3,
      skipped: 0,
    });
  });

  it("keeps every local-owned field when the file re-sends an inflow", () => {
    const { events } = parseStrikeCsv(STRIKE_CSV_INFLOWS, INFLOW_OPTIONS);
    const stored = events.map((event, index) => ({
      ...event,
      note: `priced later ${index}`,
      counterparty: "Other exchange",
      pairingStatus: "paired" as const,
      pairedEventId: "evt_other_exchange",
      updatedAt: 1,
    }));

    const result = mergeImportedEvents(stored, events, INFLOW_NOW + 1);

    expect(result.imported).toBe(0);
    expect(result.updated).toBe(0);
    expect(result.duplicated).toBe(3);
    expect(result.events).toEqual(stored);
  });
});
