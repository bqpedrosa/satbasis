import type { StatementRecord } from "@satbasis/core";
import { useQuery } from "@tanstack/react-query";
import { QUERY_KEYS } from "@/lib";
import { statementRepository } from "@/lib/db";

type SourceStatements =
  | { status: "checking" }
  | { status: "failed"; retry: () => void }
  | { status: "settled"; records: readonly StatementRecord[] };

export const useSourceStatements = (sourceId: string): SourceStatements => {
  const statements = useQuery({
    queryKey: QUERY_KEYS.statements.forSource(sourceId),
    queryFn: async () => statementRepository.listStatementsForSource(sourceId),
    staleTime: 0,
    refetchOnMount: "always",
  });

  if (!statements.isFetchedAfterMount || statements.isFetching) {
    return { status: "checking" };
  }

  if (statements.isSuccess) {
    return { status: "settled", records: statements.data };
  }

  return { status: "failed", retry: () => void statements.refetch() };
};
