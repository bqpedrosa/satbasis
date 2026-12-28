import "client-only";
import {
  type ReconciliationRecord,
  type ReconciliationRepository,
  reconciliationRecordSchema,
} from "@satbasis/core";
import { db } from "./client";

export const saveReconciliation = async (
  record: ReconciliationRecord,
): Promise<void> => {
  await db.reconciliations.put(reconciliationRecordSchema.parse(record));
};

export const readReconciliation = async (
  sourceId: string,
): Promise<ReconciliationRecord | null> =>
  (await db.reconciliations.get(sourceId)) ?? null;

export const listReconciliations = async (): Promise<
  readonly ReconciliationRecord[]
> => db.reconciliations.toArray();

const forgetReconciliation = async (sourceId: string): Promise<void> => {
  await db.reconciliations.delete(sourceId);
};

export const clearReconciliations = async (): Promise<void> => {
  await db.reconciliations.clear();
};

export const reconciliationRepository: ReconciliationRepository = {
  saveReconciliation,
  readReconciliation,
  listReconciliations,
  forgetReconciliation,
  clear: clearReconciliations,
};
