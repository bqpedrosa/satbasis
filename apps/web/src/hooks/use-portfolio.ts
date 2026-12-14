import { useQuery } from "@tanstack/react-query";
import type { Currency, ReconciliationRecord } from "@zk-sats/core";
import { useMemo } from "react";
import {
  derivePortfolioSnapshot,
  deriveWalletShortWalks,
  QUERY_KEYS,
} from "@/lib";
import { listEvents, listGroups, readReconciliation } from "@/lib/db";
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
    queryKey: QUERY_KEYS.reconciliations.forSources(
      sources.data?.map((source) => source.id) ?? [],
    ),
    queryFn: async (): Promise<ReconciliationRecord[]> => {
      const records = await Promise.all(
        (sources.data ?? []).map((source) => readReconciliation(source.id)),
      );

      return records.filter(
        (record): record is ReconciliationRecord => record !== null,
      );
    },
    enabled: sources.data !== undefined,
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
      chainState.data === undefined ||
      summaries.data === undefined ||
      unlinkedOutputs.data === undefined ||
      reconciliations.data === undefined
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
            },
            Date.now(),
          ),
    [
      events.data,
      prices.data,
      fx.data,
      groups.data,
      sources.data,
      chainState.data,
      summaries.data,
      unlinkedOutputs.data,
      reconciliations.data,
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
      chainState.isPending ||
      summaries.isPending ||
      unlinkedOutputs.isPending ||
      reconciliations.isPending,
    isError:
      events.isError ||
      prices.isError ||
      groups.isError ||
      sources.isError ||
      chainState.isError ||
      summaries.isError ||
      unlinkedOutputs.isError ||
      reconciliations.isError,
    refetch: async () => {
      await Promise.all([
        events.refetch(),
        prices.refetch(),
        fx.refetch(),
        groups.refetch(),
        sources.refetch(),
        chainState.refetch(),
        summaries.refetch(),
        unlinkedOutputs.refetch(),
        reconciliations.refetch(),
      ]);
    },
  };
};
