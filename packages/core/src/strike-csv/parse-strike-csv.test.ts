import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { LEDGER_EVENT_TYPES, ledgerEventSchema } from "../contract";
import {
  STRIKE_CSV_CURRENT_DIALECT,
  STRIKE_CSV_INFLOWS,
  STRIKE_CSV_QUOTED_BOM_CRLF,
  STRIKE_CSV_STATEMENT,
} from "../fixtures";
import { STRIKE_CSV_MISSING_COLUMNS } from "../fixtures/strike-csv";
import { LEDGER_EVENT_ID_NAMESPACE, makeLedgerEventId } from "../ledger";
import { parseStrikeCsv } from "./parse-strike-csv";

const NOW = Date.UTC(2026, 9, 1);
const OPTIONS = {
  fileName: "2026-09 Account Statement.csv",
  sourceId: "src_strike_csv",
  sourceLabel: "Strike CSV export",
  now: NOW,
} as const;

const CURRENT_PURCHASE_ID = "dddddddd-dddd-4ddd-8ddd-dddddddddddd";
const CURRENT_DEPOSIT_ID = "eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee";
const CURRENT_SEND_ID = "ffffffff-ffff-4fff-8fff-ffffffffffff";
const CURRENT_RECEIVE_ID = "cccccccc-cccc-4ccc-8ccc-cccccccccccc";
const JANUARY_RECEIVE_ID = "1a2b3c4d-5e6f-4a7b-8c9d-0e1f2a3b4c5d";
const FEBRUARY_CREDIT_ID = "2b3c4d5e-6f7a-4b8c-9d0e-1f2a3b4c5d6e";
const MAY_RECEIVE_ID = "3c4d5e6f-7a8b-4c9d-8e0f-2a3b4c5d6e7f";
const JANUARY_RECEIVE_HASH =
  "9a9a9a9a9a9a9a9a9a9a9a9a9a9a9a9a9a9a9a9a9a9a9a9a9a9a9a9a9a9a9a9a";
const MAY_RECEIVE_HASH =
  "8b8b8b8b8b8b8b8b8b8b8b8b8b8b8b8b8b8b8b8b8b8b8b8b8b8b8b8b8b8b8b8b";

const INFLOW_HEADER = STRIKE_CSV_INFLOWS.split("\n")[0] as string;

type InflowRow = {
  transactionId?: string;
  time?: string;
  status?: string;
  type?: string;
  amountBtc?: string;
  feeBtc?: string;
  hash?: string;
};

const inflowCsv = (overrides: InflowRow = {}): string => {
  const {
    transactionId = "cccccccc-cccc-4ccc-8ccc-cccccccccccc",
    time = "Jan 15 2025 10:20:30",
    status = "Completed",
    type = "Receive",
    amountBtc = "0.00012345",
    feeBtc = "",
    hash = "",
  } = overrides;

  return [
    INFLOW_HEADER,
    [
      transactionId,
      time,
      status,
      type,
      "",
      "",
      amountBtc,
      feeBtc,
      "",
      "",
      hash,
    ].join(","),
  ].join("\n");
};

describe("parseStrikeCsv", () => {
  it("detects the settlement currency from the amount column", () => {
    expect(
      parseStrikeCsv(STRIKE_CSV_STATEMENT, OPTIONS).settlementCurrency,
    ).toBe("EUR");
  });

  it("accepts the committed standalone synthetic Strike statement with no unrecognised rows", () => {
    const csv = readFileSync(
      new URL("../fixtures/synthetic-strike-statement.csv", import.meta.url),
      "utf8",
    );
    const { deposits, events, report, settlementCurrency } = parseStrikeCsv(
      csv,
      OPTIONS,
    );

    expect(settlementCurrency).toBe("EUR");
    expect(report.unrecognisedRows).toEqual([]);
    expect(report).toMatchObject({
      imported: 5,
      updated: 0,
      skipped: 0,
      duplicated: 0,
    });
    expect(events[0]).toMatchObject({
      type: "acquisition",
      amountMinor: 10_000,
      basisProvenance: "recorded",
    });
    expect(
      events.map((event) => ({
        externalId: event.externalId,
        type: event.type,
        sats: event.sats,
        occurredAt: event.occurredAt,
        txid: event.txid,
      })),
    ).toEqual([
      {
        externalId: "10101010-1010-4010-8010-101010101010",
        type: "acquisition",
        sats: 100_000,
        occurredAt: Date.UTC(2026, 8, 1, 9, 15, 20),
        txid: null,
      },
      {
        externalId: "30303030-3030-4030-8030-303030303030",
        type: "selfTransferOut",
        sats: 50_000,
        occurredAt: Date.UTC(2026, 8, 3, 11, 30, 45),
        txid: "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef",
      },
      {
        externalId: "40404040-4040-4040-8040-404040404040",
        type: "selfTransferIn",
        sats: 75_000,
        occurredAt: Date.UTC(2026, 8, 4, 8, 5, 9),
        txid: "fedcba9876543210fedcba9876543210fedcba9876543210fedcba9876543210",
      },
      {
        externalId: "50505050-5050-4050-8050-505050505050",
        type: "selfTransferIn",
        sats: 1_000,
        occurredAt: Date.UTC(2026, 8, 5, 12, 0, 0),
        txid: null,
      },
    ]);
    expect(deposits).toEqual([
      {
        transactionId: "20202020-2020-4020-8020-202020202020",
        occurredAt: Date.UTC(2026, 8, 2, 10, 0, 0),
        settlementCurrency: "EUR",
        amountMinor: 25_000,
      },
    ]);
  });

  it("maps a completed purchase to a recorded acquisition", () => {
    const { events } = parseStrikeCsv(STRIKE_CSV_STATEMENT, OPTIONS);
    const [purchase] = events;

    expect(purchase).toMatchObject({
      type: "acquisition",
      amountMinor: 4_250,
      sats: 63_331,
      feeSats: null,
      settlementCurrency: "EUR",
      occurredAt: Date.UTC(2026, 8, 1, 9, 15, 20),
      basisProvenance: "recorded",
      description: null,
      externalId: "11111111-1111-4111-8111-111111111111",
      txid: null,
      sourceId: "src_strike_csv",
      sourceLabel: "Strike CSV export",
      updatedAt: NOW,
    });
    expect(purchase?.id).toBe(
      makeLedgerEventId(
        LEDGER_EVENT_ID_NAMESPACE.strikeCsv,
        "11111111-1111-4111-8111-111111111111",
      ),
    );
  });

  it("reads a bitcoin fee into feeSats", () => {
    const { events } = parseStrikeCsv(STRIKE_CSV_STATEMENT, OPTIONS);
    const withFee = events.find(
      (event) => event.externalId === "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",
    );

    expect(withFee?.feeSats).toBe(1_000);
  });

  it("maps a completed send to a pending self transfer carrying the txid", () => {
    const { events } = parseStrikeCsv(STRIKE_CSV_STATEMENT, OPTIONS);
    const send = events.find((event) => event.type === "selfTransferOut");

    expect(send).toMatchObject({
      sats: 1_487_199,
      pairingStatus: "pending",
      pairedEventId: null,
      txid: "ab".repeat(32),
      externalId: "44444444-4444-4444-8444-444444444444",
    });
  });

  it("collects completed deposits separately from ledger events", () => {
    const { deposits, events } = parseStrikeCsv(STRIKE_CSV_STATEMENT, OPTIONS);
    const [deposit] = deposits;

    expect(deposits).toHaveLength(1);
    expect(deposit).toEqual({
      transactionId: "33333333-3333-4333-8333-333333333333",
      occurredAt: Date.UTC(2026, 8, 5, 8, 52, 3),
      settlementCurrency: "EUR",
      amountMinor: 21_250,
    });
    expect(
      events.some(
        (event) => event.externalId === "33333333-3333-4333-8333-333333333333",
      ),
    ).toBe(false);
  });

  it("reports counts and skips unfinished rows", () => {
    const { report } = parseStrikeCsv(STRIKE_CSV_STATEMENT, OPTIONS);

    expect(report).toMatchObject({
      fileName: "2026-09 Account Statement.csv",
      imported: 5,
      updated: 0,
      skipped: 2,
      duplicated: 0,
    });
  });

  it("reports no row of the out-of-scope class", () => {
    const { report } = parseStrikeCsv(STRIKE_CSV_STATEMENT, OPTIONS);

    expect(report.skipped).toBe(2);
    expect(report.unrecognisedRows.map((row) => row.reason)).toEqual([
      "unrecognisedType",
      "invalidDate",
      "invalidAmount",
      "missingAmount",
      "missingTransactionId",
    ]);
  });

  it("names a reason for every row it cannot turn into an event", () => {
    const { report } = parseStrikeCsv(STRIKE_CSV_STATEMENT, OPTIONS);
    const byLine = Object.fromEntries(
      report.unrecognisedRows.map((row) => [row.line, row.reason]),
    );

    expect(byLine[9]).toBe("unrecognisedType");
    expect(byLine[10]).toBe("invalidDate");
    expect(byLine[11]).toBe("invalidAmount");
    expect(byLine[12]).toBe("missingAmount");
    expect(byLine[13]).toBe("missingTransactionId");
  });

  it("keeps a quoted delimiter inside a field and tolerates a BOM and CRLF", () => {
    const { events, report } = parseStrikeCsv(
      STRIKE_CSV_QUOTED_BOM_CRLF,
      OPTIONS,
    );

    expect(report.unrecognisedRows).toHaveLength(0);
    expect(events[0]?.description).toBe("Bought, via an on-chain transaction");
  });

  it("rejects a header that is missing the columns the parser needs", () => {
    const result = parseStrikeCsv(STRIKE_CSV_MISSING_COLUMNS, OPTIONS);

    expect(result.settlementCurrency).toBeNull();
    expect(result.events).toHaveLength(0);
    expect(result.report.unrecognisedRows).toEqual([
      {
        line: 1,
        raw: "id,date,kind,value",
        reason: "unrecognisedColumns",
      },
      {
        line: 2,
        raw: "1,2026-09-01,buy,100",
        reason: "unrecognisedColumns",
      },
    ]);
  });

  it("returns an empty result for empty input", () => {
    const result = parseStrikeCsv("", OPTIONS);

    expect(result).toMatchObject({
      settlementCurrency: null,
      events: [],
      deposits: [],
    });
    expect(result.report).toMatchObject({ imported: 0, skipped: 0 });
    expect(result.report.unrecognisedRows).toHaveLength(0);
  });

  it("assigns the same id to the same transaction across parses", () => {
    const first = parseStrikeCsv(STRIKE_CSV_STATEMENT, OPTIONS);
    const second = parseStrikeCsv(STRIKE_CSV_STATEMENT, OPTIONS);

    expect(first.events.map((event) => event.id)).toEqual(
      second.events.map((event) => event.id),
    );
  });

  it("recognises receive and credit rows and still rejects an unknown type", () => {
    const inflows = parseStrikeCsv(STRIKE_CSV_INFLOWS, OPTIONS);

    expect(inflows.report.unrecognisedRows).toHaveLength(0);
    expect(inflows.report.imported).toBe(3);

    const mixedCase = parseStrikeCsv(
      inflowCsv({ type: "  RECEIVE  " }),
      OPTIONS,
    );

    expect(mixedCase.report.unrecognisedRows).toHaveLength(0);
    expect(mixedCase.events).toHaveLength(1);

    const statement = parseStrikeCsv(STRIKE_CSV_STATEMENT, OPTIONS);

    expect(statement.report.unrecognisedRows).toContainEqual(
      expect.objectContaining({ line: 9, reason: "unrecognisedType" }),
    );
  });

  it("turns each receive row into one inflow worth its absolute BTC amount", () => {
    const { events, deposits, report } = parseStrikeCsv(
      STRIKE_CSV_INFLOWS,
      OPTIONS,
    );
    const receiveSats = events
      .filter((event) => event.type === "selfTransferIn" && event.txid !== null)
      .map((event) => event.sats)
      .sort((left, right) => left - right);

    expect(events).toHaveLength(3);
    expect(receiveSats).toEqual([12_345, 67_890]);
    expect(deposits).toEqual([]);
    expect(report.imported).toBe(3);
  });

  it("maps a receive row to a pending self transfer with no acquisition fields", () => {
    const { events, report } = parseStrikeCsv(STRIKE_CSV_INFLOWS, OPTIONS);
    const receive = events.find(
      (event) => event.externalId === JANUARY_RECEIVE_ID,
    );

    expect(receive).toMatchObject({
      type: "selfTransferIn",
      pairingStatus: "pending",
      pairedEventId: null,
    });
    expect(receive).not.toHaveProperty("amountMinor");
    expect(receive).not.toHaveProperty("basisProvenance");
    expect(receive).not.toHaveProperty("classification");
    expect(report.skipped).toBe(0);
    expect(events.some((event) => event.type === "selfTransferOut")).toBe(
      false,
    );
  });

  it("reads the transaction hash into txid and leaves a blank hash null", () => {
    const { events } = parseStrikeCsv(STRIKE_CSV_INFLOWS, OPTIONS);

    expect(
      events.find((event) => event.externalId === JANUARY_RECEIVE_ID)?.txid,
    ).toBe(JANUARY_RECEIVE_HASH);
    expect(
      events.find((event) => event.externalId === MAY_RECEIVE_ID)?.txid,
    ).toBe(MAY_RECEIVE_HASH);
    expect(
      events.find((event) => event.externalId === FEBRUARY_CREDIT_ID)?.txid,
    ).toBeNull();

    const padded = parseStrikeCsv(
      inflowCsv({ hash: `  ${JANUARY_RECEIVE_HASH}  ` }),
      OPTIONS,
    );

    expect(padded.events[0]?.txid).toBe(JANUARY_RECEIVE_HASH);
  });

  it("keeps a blank bitcoin fee null and rejects a non-numeric one", () => {
    const { events } = parseStrikeCsv(STRIKE_CSV_INFLOWS, OPTIONS);

    expect(events.every((event) => event.feeSats === null)).toBe(true);

    const withFee = parseStrikeCsv(
      inflowCsv({ feeBtc: "0.00001000" }),
      OPTIONS,
    );

    expect(withFee.events[0]?.feeSats).toBe(1_000);

    const invalid = parseStrikeCsv(
      inflowCsv({ feeBtc: "not-a-number" }),
      OPTIONS,
    );

    expect(invalid.events).toHaveLength(0);
    expect(invalid.report.unrecognisedRows).toEqual([
      expect.objectContaining({ line: 2, reason: "invalidAmount" }),
    ]);
  });

  it("maps the rest of an inflow row as the shared event base", () => {
    const { events } = parseStrikeCsv(STRIKE_CSV_INFLOWS, OPTIONS);
    const receive = events.find(
      (event) => event.externalId === JANUARY_RECEIVE_ID,
    );

    expect(receive).toMatchObject({
      occurredAt: Date.UTC(2025, 0, 15, 10, 20, 30),
      settlementCurrency: "EUR",
      description: null,
      externalId: JANUARY_RECEIVE_ID,
      updatedAt: NOW,
      note: null,
      counterparty: null,
      sourceId: "src_strike_csv",
      sourceLabel: "Strike CSV export",
    });
    expect(receive?.id).toBe(
      makeLedgerEventId(
        LEDGER_EVENT_ID_NAMESPACE.strikeCsv,
        JANUARY_RECEIVE_ID,
      ),
    );
  });

  it("skips an inflow row whose status is not completed", () => {
    const pendingReceive = parseStrikeCsv(
      inflowCsv({ type: "Receive", status: "Pending" }),
      OPTIONS,
    );
    const failedCredit = parseStrikeCsv(
      inflowCsv({ type: "Credit", status: "Failed" }),
      OPTIONS,
    );

    expect(pendingReceive.events).toHaveLength(0);
    expect(pendingReceive.report.skipped).toBe(1);
    expect(pendingReceive.report.unrecognisedRows).toHaveLength(0);
    expect(failedCredit.events).toHaveLength(0);
    expect(failedCredit.report.skipped).toBe(1);
    expect(failedCredit.report.unrecognisedRows).toHaveLength(0);
  });

  it("keeps the same reason codes for an unreadable inflow row", () => {
    const missingId = parseStrikeCsv(inflowCsv({ transactionId: "" }), OPTIONS);
    const missingAmount = parseStrikeCsv(inflowCsv({ amountBtc: "" }), OPTIONS);
    const invalidDate = parseStrikeCsv(
      inflowCsv({ time: "NotADate" }),
      OPTIONS,
    );

    expect(missingId.report.unrecognisedRows).toEqual([
      expect.objectContaining({ reason: "missingTransactionId" }),
    ]);
    expect(missingAmount.report.unrecognisedRows).toEqual([
      expect.objectContaining({ reason: "missingAmount" }),
    ]);
    expect(invalidDate.report.unrecognisedRows).toEqual([
      expect.objectContaining({ reason: "invalidDate" }),
    ]);
  });

  it("counts every inflow as imported and reports none unrecognised", () => {
    const { report } = parseStrikeCsv(STRIKE_CSV_INFLOWS, OPTIONS);

    expect(report).toMatchObject({
      imported: 3,
      skipped: 0,
      updated: 0,
      duplicated: 0,
    });
    expect(report.unrecognisedRows).toEqual([]);
  });

  it("reproduces the three synthetic inflow rows in their own fixture", () => {
    const { events } = parseStrikeCsv(STRIKE_CSV_INFLOWS, OPTIONS);

    expect(events.reduce((total, event) => total + event.sats, 0)).toBe(80_277);
    expect(events.map((event) => event.externalId)).toEqual([
      JANUARY_RECEIVE_ID,
      FEBRUARY_CREDIT_ID,
      MAY_RECEIVE_ID,
    ]);
    expect(events.map((event) => event.occurredAt)).toEqual([
      Date.UTC(2025, 0, 15, 10, 20, 30),
      Date.UTC(2025, 1, 18, 14, 45, 0),
      Date.UTC(2025, 4, 12, 8, 30, 45),
    ]);
    expect(events.map((event) => event.txid)).toEqual([
      JANUARY_RECEIVE_HASH,
      null,
      MAY_RECEIVE_HASH,
    ]);
  });

  it("maps the credit row without a hash to the same pending inflow", () => {
    const { events, deposits, report } = parseStrikeCsv(
      STRIKE_CSV_INFLOWS,
      OPTIONS,
    );
    const credit = events.find(
      (event) => event.externalId === FEBRUARY_CREDIT_ID,
    );

    expect(credit).toMatchObject({
      type: "selfTransferIn",
      sats: 42,
      txid: null,
      pairingStatus: "pending",
      pairedEventId: null,
    });
    expect(deposits).toEqual([]);
    expect(report.skipped).toBe(0);
  });

  it("produces only pending transfers and never an unpaired one", () => {
    const inflows = parseStrikeCsv(STRIKE_CSV_INFLOWS, OPTIONS);
    const statement = parseStrikeCsv(STRIKE_CSV_STATEMENT, OPTIONS);
    const transfers = [...inflows.events, ...statement.events].filter(
      (event) =>
        event.type === "selfTransferIn" || event.type === "selfTransferOut",
    );

    expect(transfers).not.toHaveLength(0);
    expect(transfers.every((event) => event.pairingStatus === "pending")).toBe(
      true,
    );
  });

  it("dispatches a receive row to the inbound mapper, not the send mapper", () => {
    const receive = parseStrikeCsv(inflowCsv({ type: "Receive" }), OPTIONS);
    const credit = parseStrikeCsv(inflowCsv({ type: "Credit" }), OPTIONS);

    expect(receive.events[0]?.type).toBe("selfTransferIn");
    expect(credit.events[0]?.type).toBe("selfTransferIn");
  });

  it("treats every row as completed when the statement carries no Status column", () => {
    const { deposits, events, report, settlementCurrency } = parseStrikeCsv(
      STRIKE_CSV_CURRENT_DIALECT,
      OPTIONS,
    );

    expect(settlementCurrency).toBe("EUR");
    expect(report).toMatchObject({ imported: 4, skipped: 0 });
    expect(report.unrecognisedRows).toEqual([]);
    expect(events).toHaveLength(3);
    expect(deposits).toHaveLength(1);
    expect(events.map((event) => event.externalId)).toEqual([
      CURRENT_PURCHASE_ID,
      CURRENT_SEND_ID,
      CURRENT_RECEIVE_ID,
    ]);
  });

  it("resolves Reference as the dedup key and Date & Time (UTC) as the row time", () => {
    const { deposits, events } = parseStrikeCsv(
      STRIKE_CSV_CURRENT_DIALECT,
      OPTIONS,
    );
    const purchase = events.find(
      (event) => event.externalId === CURRENT_PURCHASE_ID,
    );
    const send = events.find((event) => event.externalId === CURRENT_SEND_ID);
    const receive = events.find(
      (event) => event.externalId === CURRENT_RECEIVE_ID,
    );

    expect(purchase).toMatchObject({
      type: "acquisition",
      amountMinor: 4_250,
      sats: 63_331,
      basisProvenance: "recorded",
      occurredAt: Date.UTC(2026, 8, 1, 9, 15, 20),
      txid: null,
    });
    expect(purchase?.id).toBe(
      makeLedgerEventId(
        LEDGER_EVENT_ID_NAMESPACE.strikeCsv,
        CURRENT_PURCHASE_ID,
      ),
    );
    expect(send).toMatchObject({
      type: "selfTransferOut",
      sats: 1_487_199,
      pairingStatus: "pending",
      txid: "ab".repeat(32),
      occurredAt: Date.UTC(2026, 8, 3, 9, 15, 20),
    });
    expect(receive).toMatchObject({
      type: "selfTransferIn",
      sats: 54_321,
      pairingStatus: "pending",
      txid: "cd".repeat(32),
      occurredAt: Date.UTC(2026, 8, 4, 9, 15, 20),
    });
    expect(deposits).toEqual([
      {
        transactionId: CURRENT_DEPOSIT_ID,
        occurredAt: Date.UTC(2026, 8, 2, 9, 15, 20),
        settlementCurrency: "EUR",
        amountMinor: 21_250,
      },
    ]);
  });

  it("skips a pending row when a Status column is present in the current dialect", () => {
    const header =
      "Reference,Date & Time (UTC),Status,Transaction Type,Amount EUR,Fee EUR,Amount BTC,Fee BTC,BTC Price,Destination,Description,Transaction Hash,Note";
    const completed = `${CURRENT_PURCHASE_ID},Sep 01 2026 09:15:20,Completed,Purchase,-42.50,,0.00063331,,67107.74,,,,`;
    const pending = `99999999-9999-4999-8999-999999999999,Sep 02 2026 09:15:20,Pending,Purchase,-42.50,,0.00063331,,67107.74,,,,`;
    const { events, report } = parseStrikeCsv(
      [header, completed, pending].join("\n"),
      OPTIONS,
    );

    expect(events.map((event) => event.externalId)).toEqual([
      CURRENT_PURCHASE_ID,
    ]);
    expect(report).toMatchObject({ imported: 1, skipped: 1 });
    expect(report.unrecognisedRows).toEqual([]);
  });

  it("keeps a type outside the mapping table unrecognised in the current dialect", () => {
    const header = STRIKE_CSV_CURRENT_DIALECT.split("\n")[0];
    const row = `${CURRENT_PURCHASE_ID},Sep 01 2026 09:15:20,Transfer,-42.50,,0.00063331,,67107.74,,,,`;
    const { events, report } = parseStrikeCsv(
      [header, row].join("\n"),
      OPTIONS,
    );

    expect(events).toHaveLength(0);
    expect(report.unrecognisedRows).toEqual([
      expect.objectContaining({ line: 2, reason: "unrecognisedType" }),
    ]);
  });

  it("keeps the five-variant union and accepts a parsed inflow", () => {
    const { events } = parseStrikeCsv(STRIKE_CSV_INFLOWS, OPTIONS);

    expect(LEDGER_EVENT_TYPES).toHaveLength(5);

    for (const event of events) {
      expect(ledgerEventSchema.safeParse(event).success).toBe(true);
    }
  });
});
