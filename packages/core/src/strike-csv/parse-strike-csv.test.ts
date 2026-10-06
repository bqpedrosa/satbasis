import { describe, expect, it } from "vitest";
import { makeLedgerEventId } from "../ledger";
import {
  STRIKE_CSV_MISSING_COLUMNS,
  STRIKE_CSV_QUOTED_BOM_CRLF,
  STRIKE_CSV_STATEMENT,
} from "../test/strike-csv";
import { parseStrikeCsv } from "./parse-strike-csv";

const NOW = Date.UTC(2026, 9, 1);
const OPTIONS = {
  fileName: "2026-09 Account Statement.csv",
  sourceId: "src_strike_csv",
  sourceLabel: "Strike CSV export",
  now: NOW,
} as const;

describe("parseStrikeCsv", () => {
  it("detects the settlement currency from the amount column", () => {
    expect(
      parseStrikeCsv(STRIKE_CSV_STATEMENT, OPTIONS).settlementCurrency,
    ).toBe("EUR");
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
      createdAt: NOW,
      updatedAt: NOW,
    });
    expect(purchase?.id).toBe(
      makeLedgerEventId("strike-csv", "11111111-1111-4111-8111-111111111111"),
    );
  });

  it("reads a bitcoin fee into feeSats", () => {
    const { events } = parseStrikeCsv(STRIKE_CSV_STATEMENT, OPTIONS);
    const withFee = events.find(
      (event) => event.externalId === "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",
    );

    expect(withFee?.feeSats).toBe(1_000);
  });

  it("maps a completed send to an unpaired self transfer carrying the txid", () => {
    const { events } = parseStrikeCsv(STRIKE_CSV_STATEMENT, OPTIONS);
    const send = events.find((event) => event.type === "selfTransferOut");

    expect(send).toMatchObject({
      sats: 1_487_199,
      amountMinor: 0,
      basisProvenance: "unknown",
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
});
