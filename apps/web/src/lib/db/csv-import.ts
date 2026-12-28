import {
  type CoinbaseCsvParseResult,
  type CsvImportReport,
  type LedgerEvent,
  mergeImportedEvents,
  parseCoinbaseCsv,
  parseStrikeCsv,
  type StatementCsvParseOptions,
  type StatementFormat,
  type StatementPeriod,
  type StatementRecord,
  type StrikeCsvDeposit,
  type StrikeCsvParseResult,
} from "@satbasis/core";
import { applyAutomaticPairing } from "./automatic-pairing";
import { db } from "./client";
import { depositRepository } from "./deposit-repository";
import { ledgerRepository } from "./ledger-repository";
import { statementRepository } from "./statement-repository";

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

const readStatementPeriod = (
  events: readonly LedgerEvent[],
  deposits: readonly StrikeCsvDeposit[],
): StatementPeriod | null => {
  const instants = [
    ...events.map((event) => event.occurredAt),
    ...deposits.map((deposit) => deposit.occurredAt),
  ];

  if (instants.length === 0) {
    return null;
  }

  return { from: Math.min(...instants), to: Math.max(...instants) };
};

const importStatementCsv = async (
  files: readonly CsvImportFile[],
  { sourceId, sourceLabel, now = Date.now() }: CsvImportOptions,
  format: StatementFormat,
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

    await db.transaction(
      "rw",
      db.events,
      db.deposits,
      db.statements,
      async () => {
        await ledgerRepository.upsertEvents(merge.events);

        if (newDeposits.length > 0) {
          await depositRepository.upsertDeposits(newDeposits);
        }

        const record: StatementRecord = {
          sourceId,
          fileName,
          format,
          importedAt: now,
          period: readStatementPeriod(parsed.events, parsedDeposits),
          unrecognisedRows: parsed.report.unrecognisedRows,
        };

        await statementRepository.saveStatements([record]);
      },
    );

    reports.push({
      ...parsed.report,
      skipped: parsed.report.skipped + merge.skipped,
      imported: merge.imported + newDeposits.length,
      updated: merge.updated,
      duplicated:
        merge.duplicated + (parsedDeposits.length - newDeposits.length),
    });
  }

  await applyAutomaticPairing(now);

  return reports;
};

export const importStrikeCsv = async (
  files: readonly CsvImportFile[],
  options: CsvImportOptions,
): Promise<CsvImportReport[]> =>
  await importStatementCsv(files, options, "strike", parseStrikeCsv);

export const importCoinbaseCsv = async (
  files: readonly CsvImportFile[],
  options: CsvImportOptions,
): Promise<CsvImportReport[]> =>
  await importStatementCsv(files, options, "coinbase", parseCoinbaseCsv);
