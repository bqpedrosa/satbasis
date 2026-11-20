import {
  type CoinbaseCsvParseResult,
  type CsvImportReport,
  mergeImportedEvents,
  parseCoinbaseCsv,
  parseStrikeCsv,
  type StatementCsvParseOptions,
  type StrikeCsvDeposit,
  type StrikeCsvParseResult,
} from "@zk-sats/core";
import { db } from "./client";
import { depositRepository } from "./deposit-repository";
import { ledgerRepository } from "./ledger-repository";

export type CsvImportFile = {
  fileName: string;
  text: string;
};

export type CsvImportOptions = {
  sourceId: string;
  sourceLabel: string | null;
  now?: number;
};

type StatementParseResult = StrikeCsvParseResult | CoinbaseCsvParseResult;

type StatementParser = (
  text: string,
  options: StatementCsvParseOptions,
) => StatementParseResult;

export const readCsvFile = async (file: File): Promise<CsvImportFile> => ({
  fileName: file.name,
  text: new TextDecoder("utf-8").decode(await file.arrayBuffer()),
});

const importStatementCsv = async (
  files: readonly CsvImportFile[],
  { sourceId, sourceLabel, now = Date.now() }: CsvImportOptions,
  parse: StatementParser,
): Promise<CsvImportReport[]> => {
  const reports: CsvImportReport[] = [];
  const [events, deletedEvents] = await Promise.all([
    ledgerRepository.listEvents(),
    ledgerRepository.listDeletedEvents(),
  ]);
  let ledgerEvents = [...events];
  const deletedEventIds = deletedEvents.map((mark) => mark.id);
  const deposits = new Map(
    (await depositRepository.listDeposits()).map((deposit) => [
      deposit.transactionId,
      deposit,
    ]),
  );

  for (const { fileName, text } of files) {
    const parsed = parse(text, {
      fileName,
      sourceId,
      sourceLabel,
      now,
    });
    const merge = mergeImportedEvents(
      ledgerEvents,
      parsed.events,
      now,
      deletedEventIds,
    );
    ledgerEvents = merge.events;

    const parsedDeposits = "deposits" in parsed ? parsed.deposits : [];
    const newDeposits: StrikeCsvDeposit[] = [];
    for (const deposit of parsedDeposits) {
      if (!deposits.has(deposit.transactionId)) {
        deposits.set(deposit.transactionId, deposit);
        newDeposits.push(deposit);
      }
    }

    await db.transaction("rw", db.events, db.deposits, async () => {
      await ledgerRepository.upsertEvents(merge.events);

      if (newDeposits.length > 0) {
        await depositRepository.upsertDeposits(newDeposits);
      }
    });

    reports.push({
      ...parsed.report,
      skipped: parsed.report.skipped + merge.skipped,
      imported: merge.imported + newDeposits.length,
      updated: merge.updated,
      duplicated:
        merge.duplicated + (parsedDeposits.length - newDeposits.length),
    });
  }

  return reports;
};

export const importStrikeCsv = async (
  files: readonly CsvImportFile[],
  options: CsvImportOptions,
): Promise<CsvImportReport[]> =>
  await importStatementCsv(files, options, parseStrikeCsv);

export const importCoinbaseCsv = async (
  files: readonly CsvImportFile[],
  options: CsvImportOptions,
): Promise<CsvImportReport[]> =>
  await importStatementCsv(files, options, parseCoinbaseCsv);
