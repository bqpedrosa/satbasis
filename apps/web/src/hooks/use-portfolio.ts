import { useQuery } from "@tanstack/react-query";
import { useMemo } from "react";
import { type Currency, derivePortfolioSnapshot, QUERY_KEYS } from "@/lib";
import { listEvents, listGroups, listUtxos } from "@/lib/db";
import { listSources } from "@/lib/sources-store";
import { usePriceSeries } from "./use-price-series";

export const usePortfolio = (currency: Currency) => {
  const events = useQuery({
    queryKey: QUERY_KEYS.ledger.allEvents,
    queryFn: listEvents,
  });
  const groups = useQuery({
    queryKey: QUERY_KEYS.ledger.groups,
    queryFn: listGroups,
  });
  const sources = useQuery({
    queryKey: QUERY_KEYS.sources.all,
    queryFn: async () => listSources(),
  });
  const prices = usePriceSeries(currency);
  const walletIds = useMemo(
    () =>
      (sources.data ?? [])
        .filter((source) => source.kind === "wallet")
        .map((source) => source.id)
        .sort(),
    [sources.data],
  );
  const chainState = useQuery({
    queryKey: QUERY_KEYS.wallets.chainState(walletIds),
    queryFn: async () =>
      (
        await Promise.all(walletIds.map((walletId) => listUtxos(walletId)))
      ).flat(),
    enabled: sources.data !== undefined,
  });
  const data = useMemo(
    () =>
      events.data === undefined ||
      prices.data === undefined ||
      groups.data === undefined ||
      sources.data === undefined ||
      chainState.data === undefined
        ? undefined
        : derivePortfolioSnapshot(
            {
              events: events.data,
              prices: prices.data,
              groups: groups.data,
              sources: sources.data,
              chainState: chainState.data,
            },
            Date.now(),
          ),
    [events.data, prices.data, groups.data, sources.data, chainState.data],
  );

  return {
    data,
    isEmpty: events.data !== undefined && events.data.length === 0,
    isPending:
      events.isPending ||
      prices.isPending ||
      groups.isPending ||
      sources.isPending ||
      chainState.isPending,
    isError:
      events.isError ||
      prices.isError ||
      groups.isError ||
      sources.isError ||
      chainState.isError,
    refetch: async () => {
      await Promise.all([
        events.refetch(),
        prices.refetch(),
        groups.refetch(),
        sources.refetch(),
        chainState.refetch(),
      ]);
    },
  };
};
