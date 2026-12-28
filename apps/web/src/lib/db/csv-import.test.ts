import "fake-indexeddb/auto";
import type {
  CsvImportReport,
  SelfTransferInEvent,
  SelfTransferOutEvent,
} from "@satbasis/core";
import { makeLedgerEventId, parseStrikeCsv } from "@satbasis/core";
import {
  COINBASE_CSV_EXPORT,
  COINBASE_CSV_HEADER,
  COINBASE_CSV_PREAMBLE,
  STRIKE_CSV_INFLOWS,
  STRIKE_CSV_QUOTED_BOM_CRLF,
  STRIKE_CSV_STATEMENT,
} from "@satbasis/core/fixtures";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { db } from "./client";
import {
  type CsvImportFile,
  deleteStoredLedgerEvent,
  importCoinbaseCsv,
  importStrikeCsv,
  listDeposits,
  listEvents,
  listStatements,
  listStatementsForSource,
  readCsvFile,
  upsertEvents,
} from "./index";

const NOW = Date.UTC(2026, 9, 1);
const OPTIONS = {
  sourceId: "src_strike_csv",
  sourceLabel: "Strike CSV export",
  now: NOW,
} as const;

const statement = (
  fileName = "2026-09 Account Statement.csv",
): CsvImportFile => ({
  fileName,
  text: STRIKE_CSV_STATEMENT,
});

const inflowFile = (): CsvImportFile => ({
  fileName: "inflows.csv",
  text: STRIKE_CSV_INFLOWS,
});

const importStatement = (
  files: readonly CsvImportFile[],
  now = NOW,
): Promise<CsvImportReport[]> => importStrikeCsv(files, { ...OPTIONS, now });

const expectNoOpReimport = (report: CsvImportReport | undefined) =>
  expect(report).toMatchObject({ imported: 0, updated: 0, duplicated: 5 });

const parseStatement = () =>
  parseStrikeCsv(STRIKE_CSV_STATEMENT, {
    fileName: "statement.csv",
    ...OPTIONS,
  });

beforeEach(async () => {
  await db.open();
  await db.events.clear();
  await db.deposits.clear();
  await db["deleted-events"].clear();
  await db.statements.clear();
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe("readCsvFile", () => {
  it("decodes UTF-8 bytes to text and keeps the file name", async () => {
    const decoded = await readCsvFile(
      new File([STRIKE_CSV_STATEMENT], "statement.csv", { type: "text/csv" }),
    );

    expect(decoded.fileName).toBe("statement.csv");
    expect(decoded.text).toBe(STRIKE_CSV_STATEMENT);
  });

  it("drops a leading byte order mark", async () => {
    const decoded = await readCsvFile(
      new File([STRIKE_CSV_QUOTED_BOM_CRLF], "bom.csv", { type: "text/csv" }),
    );

    expect(decoded.text.startsWith("\uFEFF")).toBe(false);
    expect(decoded.text).toContain("Bought, via an on-chain transaction");
  });
});

describe("importStrikeCsv", () => {
  it("imports new events and deposits and counts them together", async () => {
    const reports = await importStatement([statement()]);

    expect(reports).toHaveLength(1);
    expect(reports[0]).toMatchObject({
      fileName: "2026-09 Account Statement.csv",
      imported: 5,
      updated: 0,
      skipped: 2,
      duplicated: 0,
    });
    expect(reports[0]?.unrecognisedRows).toHaveLength(5);
    expect(await listEvents()).toHaveLength(4);
    expect(await listDeposits()).toHaveLength(1);
  });

  it("stamps every persisted event with the source it was imported into", async () => {
    await importStatement([statement()]);

    const events = await listEvents();

    expect(events).not.toHaveLength(0);
    expect(
      events.every(
        (event) =>
          event.sourceId === "src_strike_csv" &&
          event.sourceLabel === "Strike CSV export",
      ),
    ).toBe(true);
  });

  it("updates a changed source-owned field and stamps updatedAt", async () => {
    await importStatement([statement()]);

    const changed = STRIKE_CSV_STATEMENT.replace("-42.50", "-50.00");
    const reports = await importStatement(
      [{ fileName: "statement.csv", text: changed }],
      NOW + 1,
    );

    expect(reports[0]).toMatchObject({
      imported: 0,
      updated: 1,
      duplicated: 4,
    });

    const updated = (await listEvents()).find(
      (event) => event.type === "acquisition" && event.amountMinor === 5_000,
    );

    expect(updated?.updatedAt).toBe(NOW + 1);
  });

  it("counts a no-op re-import as duplicated and leaves the rows untouched", async () => {
    await importStatement([statement()]);
    const before = await listEvents();

    const reports = await importStatement([statement()], NOW + 1);
    const after = await listEvents();

    expectNoOpReimport(reports[0]);
    expect(after).toEqual(before);
    expect(await listDeposits()).toHaveLength(1);
  });

  it("keeps the stored deposit when a re-import carries a different amount", async () => {
    await importStatement([statement()]);
    const before = await listDeposits();

    const changed = STRIKE_CSV_STATEMENT.replace(
      "Sep 05 2026 08:52:03,Completed,Deposit,212.50",
      "Sep 07 2026 10:00:00,Completed,Deposit,300.00",
    );
    const reports = await importStatement(
      [{ fileName: "statement.csv", text: changed }],
      NOW + 1,
    );
    const after = await listDeposits();

    expectNoOpReimport(reports[0]);
    expect(after).toEqual(before);
    expect(after).toEqual([
      {
        transactionId: "33333333-3333-4333-8333-333333333333",
        occurredAt: Date.UTC(2026, 8, 5, 8, 52, 3),
        settlementCurrency: "EUR",
        amountMinor: 21_250,
      },
    ]);
  });

  it("keeps the stored deposit when a re-import is denominated otherwise", async () => {
    await importStatement([statement()]);

    const lines = STRIKE_CSV_STATEMENT.split("\n");
    const header = lines[0];
    const depositRow = lines.find((line) => line.includes(",Deposit,"));

    if (header === undefined || depositRow === undefined) {
      throw new Error(
        "the fixture statement should carry a header and a deposit",
      );
    }

    const reDenominated = [
      header.replace("Amount EUR", "Amount USD"),
      depositRow.replace(
        "Sep 05 2026 08:52:03,Completed,Deposit,212.50",
        "Sep 07 2026 10:00:00,Completed,Deposit,300.00",
      ),
    ].join("\n");
    const reports = await importStatement(
      [{ fileName: "statement.csv", text: reDenominated }],
      NOW + 1,
    );

    expect(reports[0]).toMatchObject({
      imported: 0,
      updated: 0,
      duplicated: 1,
    });
    expect(await listDeposits()).toEqual([
      {
        transactionId: "33333333-3333-4333-8333-333333333333",
        occurredAt: Date.UTC(2026, 8, 5, 8, 52, 3),
        settlementCurrency: "EUR",
        amountMinor: 21_250,
      },
    ]);
  });

  it("keeps a stored note and pairing when the source re-sends the row", async () => {
    const { events } = parseStatement();
    const acquisition = events.find((event) => event.type === "acquisition");
    const send = events.find((event) => event.type === "selfTransferOut");

    if (acquisition === undefined || send === undefined) {
      throw new Error("the fixture statement should parse an acquisition");
    }

    await upsertEvents([
      { ...acquisition, note: "bought at the top" },
      { ...send, pairingStatus: "paired", pairedEventId: "evt_counterpart" },
    ]);

    await importStatement([statement()]);

    const storedSend = (await listEvents()).find(
      (event) => event.type === "selfTransferOut",
    );

    expect(
      (await listEvents()).find((event) => event.id === acquisition.id)?.note,
    ).toBe("bought at the top");
    expect(
      storedSend?.type === "selfTransferOut" && storedSend.pairingStatus,
    ).toBe("paired");
    expect(
      storedSend?.type === "selfTransferOut" && storedSend.pairedEventId,
    ).toBe("evt_counterpart");
  });

  it("leaves a stored event alone when the incoming type differs", async () => {
    const { events } = parseStatement();
    const acquisition = events.find((event) => event.type === "acquisition");

    if (acquisition === undefined) {
      throw new Error("the fixture statement should parse an acquisition");
    }

    const impostor: SelfTransferInEvent = {
      id: acquisition.id,
      type: "selfTransferIn",
      occurredAt: acquisition.occurredAt,
      updatedAt: NOW,
      settlementCurrency: acquisition.settlementCurrency,
      sats: acquisition.sats,
      feeSats: null,
      description: null,
      note: null,
      sourceId: null,
      sourceLabel: null,
      counterparty: null,
      externalId: acquisition.externalId,
      txid: null,
      pairingStatus: "pending",
      pairedEventId: null,
    };

    await upsertEvents([impostor]);
    const reports = await importStatement([statement()]);
    const stored = (await listEvents()).find(
      (event) => event.id === impostor.id,
    );

    expect(stored).toEqual(impostor);
    expect(reports[0]?.updated).toBe(0);
  });

  it("stores none of a file's rows when its deposits write fails after its events write", async () => {
    vi.spyOn(db.deposits, "bulkPut").mockRejectedValueOnce(
      new Error("quota exceeded"),
    );

    await expect(importStatement([statement()])).rejects.toThrow(
      "quota exceeded",
    );

    expect(await listEvents()).toEqual([]);
    expect(await listDeposits()).toEqual([]);
  });

  it("keeps overlapping ids from two files at one row each", async () => {
    const reports = await importStatement([
      statement("a.csv"),
      statement("b.csv"),
    ]);

    expect(reports[0]).toMatchObject({ imported: 5, duplicated: 0 });
    expect(reports[1]).toMatchObject({ imported: 0, duplicated: 5 });
    expect(await listEvents()).toHaveLength(4);
    expect(await listDeposits()).toHaveLength(1);
  });

  it("imports the inflow rows and counts a re-import as duplicated", async () => {
    const first = await importStatement([inflowFile()]);
    const second = await importStatement([inflowFile()], NOW + 1);

    expect(first[0]).toMatchObject({ imported: 3, skipped: 0 });
    expect(first[0]?.unrecognisedRows).toEqual([]);
    expect(second[0]).toMatchObject({
      imported: 0,
      updated: 0,
      duplicated: 3,
    });
    expect(await listEvents()).toHaveLength(3);
  });

  it("does not re-decide a stored inflow pairing when the file is re-imported", async () => {
    await importStatement([inflowFile()]);

    const stored = (await listEvents()).find(
      (event) => event.type === "selfTransferIn" && event.txid !== null,
    );

    if (stored?.type !== "selfTransferIn") {
      throw new Error("the inflow fixture should parse a receive row");
    }

    const paired = {
      ...stored,
      note: "from another exchange",
      counterparty: "Kraken",
      pairingStatus: "paired" as const,
      pairedEventId: "evt_other_exchange",
      updatedAt: 1,
    };

    await upsertEvents([paired]);

    const reports = await importStatement([inflowFile()], NOW + 1);
    const after = (await listEvents()).find((event) => event.id === stored.id);

    expect(after).toEqual(paired);
    expect(reports[0]?.updated).toBe(0);
    expect(reports[0]?.duplicated).toBe(3);
  });
});

const coinbaseFile = (
  fileName = "coinbase-transactions.csv",
): CsvImportFile => ({
  fileName,
  text: COINBASE_CSV_EXPORT,
});

const importCoinbase = (
  files: readonly CsvImportFile[],
  now = NOW,
): Promise<CsvImportReport[]> =>
  importCoinbaseCsv(files, {
    sourceId: "src_coinbase",
    sourceLabel: "Coinbase",
    now,
  });

const COINBASE_ROW = (
  id: string,
  timestamp: string,
  quantity: string,
  total: string,
): string =>
  [
    id,
    timestamp,
    "Advanced Trade Buy",
    "BTC",
    quantity,
    "EUR",
    "90000.00",
    "€0.00",
    total,
    "€0.00",
    "",
    "",
    "",
  ].join(",");

const coinbaseSecondPeriod = (): CsvImportFile => ({
  fileName: "coinbase-transactions-h2.csv",
  text: [
    ...COINBASE_CSV_PREAMBLE,
    COINBASE_CSV_HEADER,
    COINBASE_ROW(
      "cb-buy-0002",
      "2024-01-20 08:15:30 UTC",
      "0.00500000",
      "€450.00",
    ),
    COINBASE_ROW(
      "cb-buy-0003",
      "2024-02-25 10:00:00 UTC",
      "0.00200000",
      "€180.00",
    ),
  ].join("\n"),
});

const coinbaseFiatFile = (): CsvImportFile => ({
  fileName: "coinbase-transactions-fiat.csv",
  text: [
    ...COINBASE_CSV_PREAMBLE,
    COINBASE_CSV_HEADER,
    [
      "cb-buy-0001",
      "2024-01-05 09:30:00 UTC",
      "Advanced Trade Buy",
      "BTC",
      "0.01000000",
      "EUR",
      "90000.00",
      "€900.00",
      "€900.00",
      "€0.00",
      "",
      "",
      "",
    ].join(","),
    [
      "cb-withdrawal-0001",
      "2024-02-05 10:00:00 UTC",
      "Withdrawal",
      "EUR",
      "-333.20",
      "EUR",
      "1",
      "€333.20",
      "€333.20",
      "€0.00",
      "Withdrawal to SEPA BANK ACCOUNT",
      "",
      "",
    ].join(","),
    [
      "cb-eth-buy-0001",
      "2024-03-05 10:00:00 UTC",
      "Buy",
      "ETH",
      "0.01000000",
      "EUR",
      "3000.00",
      "€30.00",
      "€30.00",
      "€0.00",
      "",
      "",
      "",
    ].join(","),
  ].join("\n"),
});

describe("importCoinbaseCsv", () => {
  it("imports the rows and writes no deposit", async () => {
    const reports = await importCoinbase([coinbaseFile()]);

    expect(reports).toHaveLength(1);
    expect(reports[0]).toMatchObject({
      fileName: "coinbase-transactions.csv",
      imported: 5,
      updated: 0,
      skipped: 0,
      duplicated: 0,
    });
    expect(reports[0]?.unrecognisedRows).toEqual([]);
    expect(await listEvents()).toHaveLength(5);
    expect(await listDeposits()).toEqual([]);
  });

  it("keeps the parser's out-of-scope rows through the merge", async () => {
    const reports = await importCoinbase([coinbaseFiatFile()]);

    expect(reports[0]).toMatchObject({
      imported: 1,
      updated: 0,
      duplicated: 0,
    });
    expect(reports[0]?.unrecognisedRows).toEqual([
      expect.objectContaining({ line: 6, reason: "unrecognisedAsset" }),
      expect.objectContaining({ line: 7, reason: "unrecognisedAsset" }),
    ]);
    expect(await listEvents()).toHaveLength(1);
  });

  it("identifies each row through the coinbase-csv namespace", async () => {
    await importCoinbase([coinbaseFile()]);

    const events = await listEvents();

    expect(events.map((event) => event.id)).toEqual(
      expect.arrayContaining([
        makeLedgerEventId("coinbase-csv", "cb-buy-0001"),
        makeLedgerEventId("coinbase-csv", "cb-receive-0001"),
      ]),
    );
    expect(makeLedgerEventId("coinbase-csv", "cb-buy-0001")).not.toBe(
      makeLedgerEventId("strike-csv", "cb-buy-0001"),
    );
  });

  it("attributes every event to the target account and the export's currency", async () => {
    await importCoinbase([coinbaseFile()]);

    const events = await listEvents();

    expect(
      events.every(
        (event) =>
          event.sourceId === "src_coinbase" &&
          event.sourceLabel === "Coinbase" &&
          event.settlementCurrency === "EUR",
      ),
    ).toBe(true);
  });

  it("merges two periods into one log without doubling an overlapping row", async () => {
    const reports = await importCoinbase([
      coinbaseFile(),
      coinbaseSecondPeriod(),
    ]);

    expect(reports[0]).toMatchObject({ imported: 5, duplicated: 0 });
    expect(reports[1]).toMatchObject({ imported: 1, duplicated: 1 });
    expect(await listEvents()).toHaveLength(6);

    const overlapping = (await listEvents()).find(
      (event) => event.externalId === "cb-buy-0002",
    );

    expect(overlapping).toMatchObject({ sats: 500_000, amountMinor: 45_000 });
  });

  it("counts a no-op re-import as duplicated", async () => {
    await importCoinbase([coinbaseFile()]);
    const before = await listEvents();

    const reports = await importCoinbase([coinbaseFile()], NOW + 1);

    expectNoOpReimport(reports[0]);
    expect(await listEvents()).toEqual(before);
  });

  it("imports a plain Sell row as a disposal and dedupes it on re-import", async () => {
    const sellFile: CsvImportFile = {
      fileName: "coinbase-sell.csv",
      text: [
        ...COINBASE_CSV_PREAMBLE,
        COINBASE_CSV_HEADER,
        [
          "cb-sell-plain-20221216",
          "2022-12-16 14:25:00 UTC",
          "Sell",
          "BTC",
          "-0.00011170",
          "EUR",
          "16500.00",
          "€1.84",
          "€1.84",
          "€0.00",
          "",
          "",
          "",
        ].join(","),
      ].join("\n"),
    };
    const [first] = await importCoinbase([sellFile]);

    expect(first?.unrecognisedRows).toEqual([]);
    expect(first).toMatchObject({ imported: 1, updated: 0, duplicated: 0 });
    const stored = await listEvents();
    expect(stored).toHaveLength(1);
    expect(stored[0]).toMatchObject({
      id: makeLedgerEventId("coinbase-csv", "cb-sell-plain-20221216"),
      type: "disposal",
      externalId: "cb-sell-plain-20221216",
      sats: 11_170,
      amountMinor: 184,
      basisProvenance: "recorded",
    });
    const [second] = await importCoinbase([sellFile], NOW + 1);

    expect(second?.unrecognisedRows).toEqual([]);
    expect(second).toMatchObject({ imported: 0, updated: 0, duplicated: 1 });
    expect(await listEvents()).toEqual(stored);
    expect(
      (await listEvents()).filter((event) => event.type === "disposal"),
    ).toHaveLength(1);
  });

  it("updates a changed source-owned field and keeps a stored pairing", async () => {
    await importCoinbase([coinbaseFile()]);
    const send = (await listEvents()).find(
      (event) => event.type === "selfTransferOut",
    );

    if (send?.type !== "selfTransferOut") {
      throw new Error("the fixture should parse a Send row");
    }

    await upsertEvents([
      {
        ...send,
        pairingStatus: "paired",
        pairedEventId: "evt_wallet_receipt",
      },
    ]);

    const changed = COINBASE_CSV_EXPORT.replace("0.00050000", "0.00040000");
    const reports = await importCoinbase(
      [{ fileName: "coinbase-transactions.csv", text: changed }],
      NOW + 1,
    );

    expect(reports[0]).toMatchObject({
      imported: 0,
      updated: 1,
      duplicated: 4,
    });

    const stored = (await listEvents()).find((event) => event.id === send.id);

    expect(stored).toMatchObject({
      type: "selfTransferOut",
      sats: 40_000,
      pairingStatus: "paired",
      pairedEventId: "evt_wallet_receipt",
      updatedAt: NOW + 1,
    });
  });

  it("counts an id another account already holds as duplicated and writes nothing", async () => {
    await importCoinbase([coinbaseFile()]);
    const before = await listEvents();

    await importCoinbaseCsv(
      [{ fileName: "second-account.csv", text: COINBASE_CSV_EXPORT }],
      {
        sourceId: "src_other_coinbase",
        sourceLabel: "Coinbase second",
        now: NOW + 1,
      },
    );

    const after = await listEvents();

    expect(after).toEqual(before);
    expect(after.every((event) => event.sourceId === "src_coinbase")).toBe(
      true,
    );
  });
});

const deleteOneStoredEvent = async (): Promise<string> => {
  const victim = (await listEvents())[0];

  if (victim === undefined) {
    throw new Error("the import must store at least one event");
  }

  expect(await deleteStoredLedgerEvent(victim.id)).toMatchObject({
    id: victim.id,
  });
  expect((await listEvents()).some((event) => event.id === victim.id)).toBe(
    false,
  );

  return victim.id;
};

describe("a deleted event and its producer", () => {
  it("C4 — writes no event for an id a tombstone holds and counts that row as skipped", async () => {
    const [first] = await importStatement([statement()]);
    const unfinishedRows = first?.skipped ?? 0;
    const storedBefore = await listEvents();
    const victimId = await deleteOneStoredEvent();

    const [report] = await importStatement([statement()]);

    expect(unfinishedRows).toBe(2);
    expect(storedBefore).toHaveLength(4);
    expect(report).toMatchObject({
      imported: 0,
      updated: 0,
      duplicated: 4,
      skipped: unfinishedRows + 1,
    });
    expect(report?.unrecognisedRows).toEqual(first?.unrecognisedRows);
    expect(first?.unrecognisedRows.length).toBeGreaterThan(0);
    expect(await listEvents()).toHaveLength(3);
    expect((await listEvents()).some((event) => event.id === victimId)).toBe(
      false,
    );
    expect(await db["deleted-events"].get(victimId)).toMatchObject({
      id: victimId,
    });
  });

  it("C5 — a Coinbase row whose id a tombstone holds is skipped the same way", async () => {
    const [first] = await importCoinbase([coinbaseFile()]);
    const victimId = await deleteOneStoredEvent();

    const [report] = await importCoinbase([coinbaseFile()]);

    expect(first?.skipped).toBe(0);
    expect(report).toMatchObject({
      imported: 0,
      updated: 0,
      duplicated: 4,
      skipped: 1,
    });
    expect(report?.unrecognisedRows).toEqual([]);
    expect(await listEvents()).toHaveLength(4);
    expect((await listEvents()).some((event) => event.id === victimId)).toBe(
      false,
    );
  });
});

describe("statement records", () => {
  it("writes one statement record per file inside the transaction that writes its rows", async () => {
    await importStatement([statement()]);

    const records = await listStatementsForSource(OPTIONS.sourceId);

    expect(records).toHaveLength(1);
    expect(records[0]).toMatchObject({
      sourceId: "src_strike_csv",
      fileName: "2026-09 Account Statement.csv",
      format: "strike",
      importedAt: NOW,
      period: {
        from: Date.UTC(2026, 8, 1, 9, 15, 20),
        to: Date.UTC(2026, 8, 14, 15, 14, 35),
      },
    });
  });

  it("writes one record for each file of a multi-file import", async () => {
    await importStatement([statement("a.csv"), statement("b.csv")]);

    const records = await listStatementsForSource(OPTIONS.sourceId);

    expect(records.map((record) => record.fileName)).toEqual([
      "a.csv",
      "b.csv",
    ]);
  });

  it("writes no record, no event and no deposit when the record's own write fails", async () => {
    vi.spyOn(db.statements, "bulkPut").mockRejectedValueOnce(
      new Error("quota exceeded"),
    );

    await expect(importStatement([statement()])).rejects.toThrow(
      "quota exceeded",
    );

    expect(await listStatements()).toEqual([]);
    expect(await listEvents()).toEqual([]);
    expect(await listDeposits()).toEqual([]);
  });

  it("updates the one record a re-imported file already has and adds no second", async () => {
    await importStatement([statement()]);

    await importStatement([statement()], NOW + 60_000);

    const records = await listStatementsForSource(OPTIONS.sourceId);

    expect(records).toHaveLength(1);
    expect(records[0]?.importedAt).toBe(NOW + 60_000);
  });

  it("keeps two records when two accounts import files of the same name", async () => {
    await importStatement([statement()]);

    await importStrikeCsv([statement()], {
      ...OPTIONS,
      sourceId: "src_other_strike",
      now: NOW + 1,
    });

    const records = await listStatements();

    expect(records.map((record) => record.sourceId).sort()).toEqual([
      "src_other_strike",
      "src_strike_csv",
    ]);
  });

  it("keeps every row the parser could not read with its line, raw text and reason", async () => {
    await importStatement([statement()]);

    const [record] = await listStatementsForSource(OPTIONS.sourceId);

    expect(
      record?.unrecognisedRows.map((row) => [row.line, row.reason]),
    ).toEqual([
      [9, "unrecognisedType"],
      [10, "invalidDate"],
      [11, "invalidAmount"],
      [12, "missingAmount"],
      [13, "missingTransactionId"],
    ]);
    expect(record?.unrecognisedRows[0]?.raw).toContain(
      "77777777-7777-4777-8777-777777777777",
    );
  });

  it("stores no count of imported, updated, duplicated or skipped rows", async () => {
    await importStatement([statement()]);

    const [record] = await listStatementsForSource(OPTIONS.sourceId);

    expect(Object.keys(record ?? {}).sort()).toEqual([
      "fileName",
      "format",
      "importedAt",
      "period",
      "sourceId",
      "unrecognisedRows",
    ]);
  });

  it("takes the period over the file's deposits, so an all-deposit file is not an empty record", async () => {
    const lines = STRIKE_CSV_STATEMENT.split("\n");
    const header = lines[0];
    const depositRow = lines.find((line) => line.includes(",Deposit,"));

    if (header === undefined || depositRow === undefined) {
      throw new Error(
        "the fixture statement should carry a header and a deposit",
      );
    }

    await importStatement([
      { fileName: "deposits-only.csv", text: [header, depositRow].join("\n") },
    ]);

    const [record] = await listStatementsForSource(OPTIONS.sourceId);

    expect(record?.period).toEqual({
      from: Date.UTC(2026, 8, 5, 8, 52, 3),
      to: Date.UTC(2026, 8, 5, 8, 52, 3),
    });
    expect(await listEvents()).toEqual([]);
    expect(await listDeposits()).toHaveLength(1);
  });

  it("records a file that landed and produced nothing with a null period", async () => {
    const header = STRIKE_CSV_STATEMENT.split("\n")[0] ?? "";

    await importStatement([{ fileName: "empty.csv", text: header }]);

    const [record] = await listStatementsForSource(OPTIONS.sourceId);

    expect(record?.period).toBeNull();
    expect(record?.unrecognisedRows).toEqual([]);
  });

  it("names the coinbase dialect on a coinbase export's record", async () => {
    await importCoinbase([coinbaseFile()]);

    const [record] = await listStatementsForSource("src_coinbase");

    expect(record?.format).toBe("coinbase");
    expect(record?.period).toEqual({
      from: Date.UTC(2024, 0, 2, 10, 0, 0),
      to: Date.UTC(2024, 1, 20, 16, 45, 0),
    });
  });
});

describe("automatic transaction-hash pairing after a statement import", () => {
  const HEADER = STRIKE_CSV_STATEMENT.split("\n")[0] ?? "";
  const SEND_TXID = "e1".repeat(32);
  const OTHER_TXID = "e2".repeat(32);

  const strikeTransfer = (
    transactionId: string,
    type: "Send" | "Receive",
    btc: string,
    txid: string,
  ): CsvImportFile => ({
    fileName: `${transactionId}.csv`,
    text: [
      HEADER,
      `${transactionId},Jun 02 2026 12:00:00,Completed,${type},,,${btc},,,,${txid}`,
    ].join("\n"),
  });

  const importInto = (file: CsvImportFile, sourceId: string, now: number) =>
    importStrikeCsv([file], {
      sourceId,
      sourceLabel: sourceId,
      now,
    });

  const transfersFor = async (txid: string) =>
    (await listEvents()).filter(
      (event) =>
        event.txid === txid &&
        (event.type === "selfTransferOut" || event.type === "selfTransferIn"),
    );

  it("pairs a Send and a Receive with the same hash imported across two sources with no wallet source", async () => {
    await db.sources.clear();

    await importInto(
      strikeTransfer("tx-send-1", "Send", "-0.00200000", SEND_TXID),
      "src_send_exchange",
      NOW,
    );

    const afterSend = await transfersFor(SEND_TXID);

    expect(afterSend).toHaveLength(1);
    expect(afterSend[0]).toMatchObject({
      type: "selfTransferOut",
      pairingStatus: "pending",
      pairedEventId: null,
    });

    await importInto(
      strikeTransfer("tx-receive-1", "Receive", "0.00150000", SEND_TXID),
      "src_receive_exchange",
      NOW + 2_000,
    );

    const afterReceive = await transfersFor(SEND_TXID);
    const outflow = afterReceive.find(
      (event) => event.type === "selfTransferOut",
    );
    const inflow = afterReceive.find(
      (event) => event.type === "selfTransferIn",
    );

    if (
      outflow?.type !== "selfTransferOut" ||
      inflow?.type !== "selfTransferIn"
    ) {
      throw new Error("the import should store one Send and one Receive");
    }

    expect(afterReceive).toHaveLength(2);
    expect(outflow).toMatchObject({
      pairingStatus: "paired",
      pairedEventId: inflow.id,
      updatedAt: NOW + 2_000,
      sourceId: "src_send_exchange",
    });
    expect(inflow).toMatchObject({
      pairingStatus: "paired",
      pairedEventId: outflow.id,
      updatedAt: NOW + 2_000,
      sourceId: "src_receive_exchange",
    });
    expect(await db.sources.count()).toBe(0);
  });

  it("leaves mismatched and null hashes pending after an import", async () => {
    await importInto(
      strikeTransfer("tx-send-2", "Send", "-0.00200000", SEND_TXID),
      "src_send_exchange",
      NOW,
    );
    await importInto(
      strikeTransfer("tx-receive-2", "Receive", "0.00150000", OTHER_TXID),
      "src_receive_exchange",
      NOW + 1_000,
    );

    const mismatch = await transfersFor(SEND_TXID);
    const other = await transfersFor(OTHER_TXID);

    expect(mismatch).toHaveLength(1);
    expect(mismatch[0]).toMatchObject({
      pairingStatus: "pending",
      pairedEventId: null,
      updatedAt: NOW,
    });
    expect(other).toHaveLength(1);
    expect(other[0]).toMatchObject({
      pairingStatus: "pending",
      pairedEventId: null,
      updatedAt: NOW + 1_000,
    });

    await importInto(
      {
        fileName: "null-hash.csv",
        text: [
          HEADER,
          "tx-null-receive,Jun 02 2026 12:00:00,Completed,Receive,,,0.00100000,,,,",
        ].join("\n"),
      },
      "src_null_source",
      NOW + 2_000,
    );

    const stored = (await listEvents()).find(
      (event) => event.externalId === "tx-null-receive",
    );

    expect(stored).toMatchObject({
      type: "selfTransferIn",
      txid: null,
      pairingStatus: "pending",
      pairedEventId: null,
    });
  });

  it("leaves every candidate pending when one hash has two matching outflows", async () => {
    await importInto(
      strikeTransfer("tx-send-a", "Send", "-0.00200000", SEND_TXID),
      "src_send_a",
      NOW,
    );
    await importInto(
      strikeTransfer("tx-send-b", "Send", "-0.00200000", SEND_TXID),
      "src_send_b",
      NOW + 1_000,
    );
    await importInto(
      strikeTransfer("tx-receive-c", "Receive", "0.00150000", SEND_TXID),
      "src_receive_c",
      NOW + 2_000,
    );

    const stored = await transfersFor(SEND_TXID);

    expect(stored).toHaveLength(3);
    expect(
      stored.every((event) =>
        event.type !== "selfTransferOut" && event.type !== "selfTransferIn"
          ? false
          : event.pairingStatus === "pending" && event.pairedEventId === null,
      ),
    ).toBe(true);
  });

  it("leaves both candidates pending when the automatic pairing write fails", async () => {
    await importInto(
      strikeTransfer("tx-send-fail", "Send", "-0.00200000", SEND_TXID),
      "src_send_exchange",
      NOW,
    );

    const realBulkPut = db.events.bulkPut.bind(db.events);
    let calls = 0;
    const failingSecondWrite = async (
      rows: Parameters<typeof realBulkPut>[0],
    ): Promise<string> => {
      calls += 1;

      if (calls === 2) {
        await realBulkPut(rows.slice(0, 1));
        throw new Error("the pairing write failed");
      }

      return await realBulkPut(rows);
    };
    vi.spyOn(db.events, "bulkPut").mockImplementation(
      failingSecondWrite as unknown as typeof db.events.bulkPut,
    );

    await expect(
      importInto(
        strikeTransfer("tx-receive-fail", "Receive", "0.00150000", SEND_TXID),
        "src_receive_exchange",
        NOW + 2_000,
      ),
    ).rejects.toThrow("the pairing write failed");

    const stored = await transfersFor(SEND_TXID);

    expect(stored).toHaveLength(2);
    expect(
      stored.every((event) =>
        event.type !== "selfTransferOut" && event.type !== "selfTransferIn"
          ? false
          : event.pairingStatus === "pending" && event.pairedEventId === null,
      ),
    ).toBe(true);
  });

  it("applies unique txid pairs after a Coinbase import with no wallet source", async () => {
    const outflow: SelfTransferOutEvent = {
      id: "evt_coinbase_out",
      type: "selfTransferOut",
      occurredAt: NOW - 10_000,
      updatedAt: NOW - 10_000,
      settlementCurrency: "EUR",
      sats: 2_000_000,
      feeSats: 500,
      description: null,
      note: null,
      sourceId: "src_seed",
      sourceLabel: "Seed",
      counterparty: null,
      externalId: "seed-out",
      txid: SEND_TXID,
      pairingStatus: "pending",
      pairedEventId: null,
    };
    const inflow: SelfTransferInEvent = {
      ...outflow,
      id: "evt_coinbase_in",
      type: "selfTransferIn",
      settlementCurrency: "EUR",
      sats: 1_500_000,
      externalId: "seed-in",
    };

    await upsertEvents([outflow, inflow]);
    await importCoinbase([coinbaseFile()], NOW + 5_000);

    const stored = await transfersFor(SEND_TXID);
    const pairedOut = stored.find((event) => event.id === outflow.id);
    const pairedIn = stored.find((event) => event.id === inflow.id);

    expect(pairedOut).toMatchObject({
      pairingStatus: "paired",
      pairedEventId: inflow.id,
      updatedAt: NOW + 5_000,
    });
    expect(pairedIn).toMatchObject({
      pairingStatus: "paired",
      pairedEventId: outflow.id,
      updatedAt: NOW + 5_000,
    });
  });
});
