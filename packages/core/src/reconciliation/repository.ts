import type { ReconciliationRecord } from "./record";

export type ReconciliationRepository = {
  saveReconciliation: (record: ReconciliationRecord) => Promise<void>;
  readReconciliation: (
    sourceId: string,
  ) => Promise<ReconciliationRecord | null>;
  forgetReconciliation: (sourceId: string) => Promise<void>;
  clear: () => Promise<void>;
};
