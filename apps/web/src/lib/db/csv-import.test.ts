import "fake-indexeddb/auto";
import type { CsvImportReport, SelfTransferInEvent } from "@zk-sats/core";
import { parseStrikeCsv } from "@zk-sats/core";
import {
  STRIKE_CSV_INFLOWS,
  STRIKE_CSV_QUOTED_BOM_CRLF,
  STRIKE_CSV_STATEMENT,
} from "@zk-sats/core/fixtures";
import { beforeEach, describe, expect, it } from "vitest";
import { db } from "./client";
import {
  type CsvImportFile,
  importStrikeCsv,
  listDeposits,
  listEvents,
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

const parseStatement = () =>
  parseStrikeCsv(STRIKE_CSV_STATEMENT, {
    fileName: "statement.csv",
    ...OPTIONS,
  });

beforeEach(async () => {
  await db.open();
  await db.events.clear();
  await db.deposits.clear();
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

    expect(reports[0]).toMatchObject({
      imported: 0,
      updated: 0,
      duplicated: 5,
    });
    expect(after).toEqual(before);
    expect(await listDeposits()).toHaveLength(1);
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
