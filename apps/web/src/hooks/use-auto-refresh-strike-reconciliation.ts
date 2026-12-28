import {
  isDormantStatementLagCorrection,
  type StatementRecord,
} from "@satbasis/core";
import { useQuery } from "@tanstack/react-query";
import { useEffect } from "react";
import { QUERY_KEYS } from "@/lib";
import {
  listEvents,
  listGroups,
  listReconciliations,
  listStatements,
} from "@/lib/db";
import { useRunStrikeReconciliation } from "./use-run-strike-reconciliation";
import { useSources } from "./use-sources";
import { useStrikeKeySourceIds } from "./use-strike-key-source-ids";

const DAY_MS = 86_400_000;

const attemptedStatementSignatures = new Map<string, string>();

const statementSetSignature = (
  statements: readonly StatementRecord[],
  sourceId: string,
): string =>
  JSON.stringify(
    statements
      .filter((statement) => statement.sourceId === sourceId)
      .sort((left, right) => left.fileName.localeCompare(right.fileName))
      .map((statement) => ({
        fileName: statement.fileName,
        format: statement.format,
        importedAt: statement.importedAt,
        period: statement.period,
        unrecognisedRows: statement.unrecognisedRows,
      })),
  );

export const resetAutoRefreshStrikeReconciliationSession = (): void => {
  attemptedStatementSignatures.clear();
};

export const useAutoRefreshStrikeReconciliation = (): void => {
  const runStrikeReconciliation = useRunStrikeReconciliation();
  const strikeKeySourceIds = useStrikeKeySourceIds();
  const sources = useSources();
  const reconciliations = useQuery({
    queryKey: QUERY_KEYS.reconciliations.all,
    queryFn: listReconciliations,
  });
  const groups = useQuery({
    queryKey: QUERY_KEYS.ledger.groups,
    queryFn: listGroups,
  });
  const events = useQuery({
    queryKey: QUERY_KEYS.ledger.allEvents,
    queryFn: listEvents,
  });
  const statements = useQuery({
    queryKey: QUERY_KEYS.statements.all,
    queryFn: listStatements,
  });

  const { mutateAsync } = runStrikeReconciliation;

  useEffect(() => {
    if (
      strikeKeySourceIds.data === undefined ||
      strikeKeySourceIds.isPending ||
      strikeKeySourceIds.isError ||
      sources.data === undefined ||
      sources.isPending ||
      sources.isError ||
      events.data === undefined ||
      events.isPending ||
      events.isError ||
      groups.data === undefined ||
      groups.isPending ||
      groups.isError ||
      reconciliations.data === undefined ||
      reconciliations.isPending ||
      reconciliations.isError ||
      statements.isPending ||
      statements.isError ||
      statements.data === undefined
    ) {
      return;
    }

    const now = Date.now();

    for (const sourceId of strikeKeySourceIds.data) {
      const signature = statementSetSignature(statements.data, sourceId);

      if (attemptedStatementSignatures.get(sourceId) === signature) {
        continue;
      }

      const record = reconciliations.data.find(
        (candidate) => candidate.sourceId === sourceId,
      );

      const shouldRefresh =
        record === undefined ||
        now - record.checkedAt > DAY_MS ||
        isDormantStatementLagCorrection(events.data, groups.data, {
          sourceId,
          checkedAt: record.checkedAt,
          ledgerSats: record.ledgerSats,
        });

      if (!shouldRefresh) {
        continue;
      }

      attemptedStatementSignatures.set(sourceId, signature);
      void mutateAsync({ sourceId }).catch(() => undefined);
    }
  }, [
    events.data,
    events.isError,
    events.isPending,
    groups.data,
    groups.isError,
    groups.isPending,
    mutateAsync,
    reconciliations.data,
    reconciliations.isError,
    reconciliations.isPending,
    sources.data,
    sources.isError,
    sources.isPending,
    statements.data,
    statements.isError,
    statements.isPending,
    strikeKeySourceIds.data,
    strikeKeySourceIds.isError,
    strikeKeySourceIds.isPending,
  ]);
};
