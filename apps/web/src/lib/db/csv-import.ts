import {
  type CsvImportReport,
  mergeImportedEvents,
  parseStrikeCsv,
  type StrikeCsvDeposit,
} from "@zk-sats/core";
import { depositRepository } from "./deposit-repository";
import { ledgerRepository } from "./ledger-repository";

export type CsvImportFile = {
  fileName: string;
  text: string;
};

export type StrikeCsvImportOptions = {
  sourceId: string;
  sourceLabel: string | null;
  now?: number;
};

export const readCsvFile = async (file: File): Promise<CsvImportFile> => ({
  fileName: file.name,
  text: new TextDecoder("utf-8").decode(await file.arrayBuffer()),
});

export const importStrikeCsv = async (
  files: readonly CsvImportFile[],
  { sourceId, sourceLabel, now = Date.now() }: StrikeCsvImportOptions,
): Promise<CsvImportReport[]> => {
  const reports: CsvImportReport[] = [];
  let events = [...(await ledgerRepository.listEvents())];
  const deposits = new Map(
    (await depositRepository.listDeposits()).map((deposit) => [
      deposit.transactionId,
      deposit,
    ]),
  );

  for (const { fileName, text } of files) {
    const parsed = parseStrikeCsv(text, {
      fileName,
      sourceId,
      sourceLabel,
      now,
    });
    const merge = mergeImportedEvents(events, parsed.events, now);
    events = merge.events;

    const newDeposits: StrikeCsvDeposit[] = [];
    for (const deposit of parsed.deposits) {
      if (!deposits.has(deposit.transactionId)) {
        deposits.set(deposit.transactionId, deposit);
        newDeposits.push(deposit);
      }
    }

    await ledgerRepository.upsertEvents(merge.events);

    if (newDeposits.length > 0) {
      await depositRepository.upsertDeposits(newDeposits);
    }

    reports.push({
      ...parsed.report,
      imported: merge.imported + newDeposits.length,
      updated: merge.updated,
      duplicated:
        merge.duplicated + (parsed.deposits.length - newDeposits.length),
    });
  }

  return reports;
};
