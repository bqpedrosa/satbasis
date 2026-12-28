import type { ReconciliationRecord, StrikeCsvDeposit } from "@satbasis/core";
import { useQuery } from "@tanstack/react-query";
import { QUERY_KEYS } from "@/lib";
import { listDeposits, readReconciliation } from "@/lib/db";

type SourceReconciliation =
  | { status: "checking" }
  | { status: "failed"; retry: () => void }
  | {
      status: "settled";
      record: ReconciliationRecord | null;
      deposits: readonly StrikeCsvDeposit[];
    };

export const useSourceReconciliation = (
  sourceId: string,
): SourceReconciliation => {
  const reconciliation = useQuery({
    queryKey: QUERY_KEYS.reconciliations.forSource(sourceId),
    queryFn: async () => {
      const record = await readReconciliation(sourceId);
      const deposits = record === null ? [] : await listDeposits();

      return { record, deposits };
    },
    staleTime: 0,
    refetchOnMount: "always",
  });

  if (reconciliation.data !== undefined) {
    return {
      status: "settled",
      record: reconciliation.data.record,
      deposits: reconciliation.data.deposits,
    };
  }

  if (reconciliation.isError) {
    return { status: "failed", retry: () => void reconciliation.refetch() };
  }

  return { status: "checking" };
};
