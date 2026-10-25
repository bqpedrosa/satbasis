import { useQuery } from "@tanstack/react-query";
import { useMemo } from "react";
import { type Currency, derivePortfolioSnapshot, QUERY_KEYS } from "@/lib";
import { listEvents, listGroups } from "@/lib/db";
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
  const prices = usePriceSeries(currency);
  const data = useMemo(
    () =>
      events.data === undefined ||
      prices.data === undefined ||
      groups.data === undefined
        ? undefined
        : derivePortfolioSnapshot(events.data, prices.data, groups.data),
    [events.data, prices.data, groups.data],
  );

  return {
    data,
    isEmpty: events.data !== undefined && events.data.length === 0,
    isPending: events.isPending || prices.isPending || groups.isPending,
    isError: events.isError || prices.isError || groups.isError,
    refetch: async () => {
      await Promise.all([events.refetch(), prices.refetch(), groups.refetch()]);
    },
  };
};
