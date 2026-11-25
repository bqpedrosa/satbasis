import "fake-indexeddb/auto";
import type { StatementRecord } from "@zk-sats/core";
import { beforeEach, describe, expect, it } from "vitest";
import { makeAcquisitionEvent, makeSource } from "../../test/backup-fixtures";
import { db } from "./client";
import {
  clearStatements,
  deleteStoredLedgerEvent,
  forgetStatementsForSource,
  ledgerRepository,
  listStatements,
  listStatementsForSource,
  reassignStoredLedgerEvent,
  saveStatements,
  statementRepository,
  upsertSources,
} from "./index";

const makeRecord = (
  overrides: Partial<StatementRecord> = {},
): StatementRecord => ({
  sourceId: "src_strike",
  fileName: "strike-2025-09.csv",
  format: "strike",
  importedAt: 1_760_000_000_000,
  period: { from: 1_757_000_000_000, to: 1_759_000_000_000 },
  unrecognisedRows: [],
  ...overrides,
});

beforeEach(async () => {
  await db.open();
  await clearStatements();
});

describe("statement storage", () => {
  it("saves a record under its source and file name, and lists only that source's records", async () => {
    const strike = makeRecord();
    const coinbase = makeRecord({
      sourceId: "src_coinbase",
      fileName: "coinbase-2025.csv",
      format: "coinbase",
      period: null,
    });

    await saveStatements([strike, coinbase]);

    expect(await listStatementsForSource("src_strike")).toEqual([strike]);
    expect(await listStatementsForSource("src_coinbase")).toEqual([coinbase]);
    expect([...(await listStatements())].sort()).toEqual(
      [strike, coinbase].sort((left, right) =>
        left.sourceId.localeCompare(right.sourceId),
      ),
    );
  });

  it("updates the one record for a re-imported file rather than adding a second", async () => {
    const first = makeRecord();
    const second = makeRecord({
      importedAt: 1_760_000_100_000,
      period: { from: 1_757_000_100_000, to: 1_759_000_100_000 },
      unrecognisedRows: [{ line: 3, raw: "bad,row", reason: "invalidAmount" }],
    });

    await saveStatements([first]);
    await saveStatements([second]);

    expect(await listStatementsForSource("src_strike")).toEqual([second]);
  });

  it("keeps two records when two accounts import files of the same name", async () => {
    const strike = makeRecord();
    const coinbase = makeRecord({
      sourceId: "src_coinbase",
      format: "coinbase",
    });

    await saveStatements([strike, coinbase]);

    expect(await listStatementsForSource("src_strike")).toEqual([strike]);
    expect(await listStatementsForSource("src_coinbase")).toEqual([coinbase]);
    expect(await listStatements()).toHaveLength(2);
  });

  it("keeps a stored record across closing and reopening the database", async () => {
    const record = makeRecord();

    await saveStatements([record]);

    db.close();
    await db.open();

    expect(await listStatementsForSource("src_strike")).toEqual([record]);
  });
});

describe("forgetStatementsForSource", () => {
  it("removes one source's records and leaves the other source's alone", async () => {
    const strike = makeRecord();
    const coinbase = makeRecord({
      sourceId: "src_coinbase",
      fileName: "coinbase-2025.csv",
      format: "coinbase",
    });

    await saveStatements([strike, coinbase]);

    await forgetStatementsForSource("src_strike");

    expect(await listStatementsForSource("src_strike")).toEqual([]);
    expect(await listStatementsForSource("src_coinbase")).toEqual([coinbase]);
  });
});

describe("clearStatements", () => {
  it("empties every record and the deletion survives a reopen", async () => {
    await saveStatements([
      makeRecord(),
      makeRecord({
        sourceId: "src_coinbase",
        fileName: "coinbase-2025.csv",
        format: "coinbase",
      }),
    ]);

    await clearStatements();

    expect(await listStatements()).toEqual([]);

    db.close();
    await db.open();

    expect(await listStatements()).toEqual([]);
  });
});

describe("statementRepository", () => {
  it("implements the statement repository port", async () => {
    const record = makeRecord();

    await statementRepository.saveStatements([record]);
    expect(await statementRepository.listStatements()).toEqual([record]);
    expect(
      await statementRepository.listStatementsForSource("src_strike"),
    ).toEqual([record]);

    await statementRepository.forgetStatementsForSource("src_strike");
    expect(
      await statementRepository.listStatementsForSource("src_strike"),
    ).toEqual([]);

    await statementRepository.saveStatements([record]);
    await statementRepository.clear();
    expect(await statementRepository.listStatements()).toEqual([]);
  });

  it("C8 — leaves every statement record untouched when an entry is reassigned or deleted", async () => {
    const record = makeRecord();
    await saveStatements([record]);
    await upsertSources([
      makeSource({ id: "src_other", kind: "strike", label: "Other" }),
    ]);
    await ledgerRepository.upsertEvents([
      makeAcquisitionEvent({ id: "evt_moved", sourceId: "src_strike" }),
    ]);

    await reassignStoredLedgerEvent("evt_moved", "src_other");
    await deleteStoredLedgerEvent("evt_moved");

    expect(await listStatements()).toEqual([record]);
  });
});
