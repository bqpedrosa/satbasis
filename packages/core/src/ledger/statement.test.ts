import { describe, expect, it } from "vitest";
import { statementRecordSchema } from "./statement";

const makeRecord = (overrides: Record<string, unknown> = {}) => ({
  sourceId: "src_strike",
  fileName: "strike-2025-09.csv",
  format: "strike",
  importedAt: 1_760_000_000_000,
  period: { from: 1_757_000_000_000, to: 1_759_000_000_000 },
  unrecognisedRows: [],
  ...overrides,
});

describe("statementRecordSchema", () => {
  it("round-trips the fields a strike statement and a coinbase export record", () => {
    expect(statementRecordSchema.parse(makeRecord())).toEqual(makeRecord());

    const coinbase = makeRecord({
      fileName: "coinbase-2025.csv",
      format: "coinbase",
    });

    expect(statementRecordSchema.parse(coinbase)).toEqual(coinbase);
  });

  it("refuses a statement format it does not know rather than defaulting one", () => {
    expect(() =>
      statementRecordSchema.parse(makeRecord({ format: "csv" })),
    ).toThrow();
  });

  it("keeps a record whose no row carried a date, with a null period", () => {
    const record = makeRecord({ period: null });

    expect(statementRecordSchema.parse(record)).toEqual(record);
  });

  it("refuses a period that ends before it starts", () => {
    expect(() =>
      statementRecordSchema.parse(
        makeRecord({ period: { from: 200, to: 100 } }),
      ),
    ).toThrow();
  });

  it("keeps every row the parser could not read with its line, raw text and reason", () => {
    const rows = [
      { line: 4, raw: "nonsense,row", reason: "missingAmount" },
      { line: 9, raw: "dogecoin,row", reason: "unrecognisedAsset" },
    ];
    const record = makeRecord({ unrecognisedRows: rows });

    expect(statementRecordSchema.parse(record).unrecognisedRows).toEqual(rows);
  });

  it("refuses a reason outside the parser's reasons", () => {
    expect(() =>
      statementRecordSchema.parse(
        makeRecord({
          unrecognisedRows: [{ line: 2, raw: "row", reason: "unparseable" }],
        }),
      ),
    ).toThrow();
  });
});
