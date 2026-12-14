import { useQuery } from "@tanstack/react-query";
import { isDormantStatementLagCorrection } from "@zk-sats/core";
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

const attemptedSourceIds = new Set<string>();

export const resetAutoRefreshStrikeReconciliationSession = (): void => {
  attemptedSourceIds.clear();
};

export const useAutoRefreshStrikeReconciliation = (): void => {
  const runStrikeReconciliation = useRunStrikeReconciliation();
  const strikeKeySourceIds = useStrikeKeySourceIds();
  const sources = useSources();
  const statements = useQuery({
    queryKey: QUERY_KEYS.statements.all,
    queryFn: listStatements,
  });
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
      statements.data === undefined ||
      statements.isPending ||
      statements.isError
    ) {
      return;
    }

    const now = Date.now();

    for (const sourceId of strikeKeySourceIds.data) {
      if (attemptedSourceIds.has(sourceId)) {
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
          statementLandedAt: statements.data
            .filter((statement) => statement.sourceId === sourceId)
            .map((statement) => statement.importedAt),
        });

      if (!shouldRefresh) {
        continue;
      }

      attemptedSourceIds.add(sourceId);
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
