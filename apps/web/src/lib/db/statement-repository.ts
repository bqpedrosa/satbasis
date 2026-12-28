import "client-only";
import {
  type StatementRecord,
  type StatementRepository,
  statementRecordSchema,
} from "@satbasis/core";
import { db } from "./client";

export const saveStatements = async (
  records: readonly StatementRecord[],
): Promise<void> => {
  await db.statements.bulkPut(
    records.map((record) => statementRecordSchema.parse(record)),
  );
};

export const listStatements = async (): Promise<readonly StatementRecord[]> =>
  db.statements.toArray();

export const listStatementsForSource = async (
  sourceId: string,
): Promise<readonly StatementRecord[]> =>
  db.statements
    .filter((record) => record.sourceId === sourceId)
    .sortBy("fileName");

export const forgetStatementsForSource = async (
  sourceId: string,
): Promise<void> => {
  await db.statements.filter((record) => record.sourceId === sourceId).delete();
};

export const clearStatements = async (): Promise<void> => {
  await db.statements.clear();
};

export const statementRepository: StatementRepository = {
  saveStatements,
  listStatements,
  listStatementsForSource,
  forgetStatementsForSource,
  clear: clearStatements,
};
