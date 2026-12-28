import type { Currency } from "@satbasis/core";
import { useQuery } from "@tanstack/react-query";
import { useMemo } from "react";
import {
  derivePortfolioSnapshot,
  deriveWalletShortWalks,
  QUERY_KEYS,
} from "@/lib";
import {
  listEvents,
  listGroups,
  listReconciliations,
  listStatements,
} from "@/lib/db";
import { useChainState } from "./use-chain-state";
import { useFxSeries } from "./use-fx-series";
import { priceSeriesQueryOptions } from "./use-price-series";
import { useSources } from "./use-sources";
import { useWalletIds } from "./use-wallet-ids";
import { useWalletSummaries } from "./use-wallet-summaries";
import { useWalletUnlinkedOutputs } from "./use-wallet-unlinked-outputs";

export const usePortfolio = (currency: Currency) => {
  const events = useQuery({
    queryKey: QUERY_KEYS.ledger.allEvents,
    queryFn: listEvents,
  });
  const groups = useQuery({
    queryKey: QUERY_KEYS.ledger.groups,
    queryFn: listGroups,
  });
  const sources = useSources();
  const reconciliations = useQuery({
    queryKey: QUERY_KEYS.reconciliations.all,
    queryFn: listReconciliations,
  });
  const statements = useQuery({
    queryKey: QUERY_KEYS.statements.all,
    queryFn: listStatements,
  });
  const prices = useQuery(priceSeriesQueryOptions(currency));
  const fx = useFxSeries();
  const walletIds = useWalletIds();
  const chainState = useChainState(walletIds);
  const summaries = useWalletSummaries(walletIds ?? []);
  const unlinkedOutputs = useWalletUnlinkedOutputs();
  const data = useMemo(
    () =>
      events.data === undefined ||
      prices.data === undefined ||
      groups.data === undefined ||
      sources.data === undefined ||
      reconciliations.data === undefined ||
      statements.data === undefined ||
      chainState.data === undefined ||
      summaries.data === undefined ||
      unlinkedOutputs.data === undefined
        ? undefined
        : derivePortfolioSnapshot(
            {
              events: events.data,
              prices: prices.data,
              fx: fx.data ?? undefined,
              groups: groups.data,
              sources: sources.data,
              reconciliations: reconciliations.data,
              chainState: chainState.data,
              unlinkedOutputs: unlinkedOutputs.data,
              shortWalks: deriveWalletShortWalks(sources.data, summaries.data),
              statements: statements.data,
            },
            Date.now(),
          ),
    [
      events.data,
      prices.data,
      fx.data,
      groups.data,
      sources.data,
      reconciliations.data,
      statements.data,
      chainState.data,
      summaries.data,
      unlinkedOutputs.data,
    ],
  );

  return {
    data,
    isEmpty: events.data !== undefined && events.data.length === 0,
    isPending:
      events.isPending ||
      prices.isPending ||
      groups.isPending ||
      sources.isPending ||
      reconciliations.isPending ||
      statements.isPending ||
      chainState.isPending ||
      summaries.isPending ||
      unlinkedOutputs.isPending,
    isError:
      events.isError ||
      prices.isError ||
      groups.isError ||
      sources.isError ||
      reconciliations.isError ||
      statements.isError ||
      chainState.isError ||
      summaries.isError ||
      unlinkedOutputs.isError,
    refetch: async () => {
      await Promise.all([
        events.refetch(),
        prices.refetch(),
        fx.refetch(),
        groups.refetch(),
        sources.refetch(),
        reconciliations.refetch(),
        statements.refetch(),
        chainState.refetch(),
        summaries.refetch(),
        unlinkedOutputs.refetch(),
      ]);
    },
  };
};
