import { useQueries, useQuery } from "@tanstack/react-query";
import {
  type Currency,
  type PriceSeries,
  SUPPORTED_CURRENCIES,
  valuationCurrency,
} from "@zk-sats/core";
import { useMemo } from "react";
import {
  derivePortfolioSnapshot,
  deriveWalletShortWalks,
  QUERY_KEYS,
  requiredPriceCurrencies,
} from "@/lib";
import { listEvents, listGroups } from "@/lib/db";
import { useChainState } from "./use-chain-state";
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
  const valuation =
    events.data === undefined
      ? undefined
      : valuationCurrency(events.data, currency);
  const requiredCurrencies = requiredPriceCurrencies(
    events.data ?? [],
    sources.data ?? [],
    currency,
  );
  const seriesQueries = useQueries({
    queries: requiredCurrencies.map((required) =>
      priceSeriesQueryOptions(required),
    ),
  });
  const seriesByCurrency: Partial<Record<Currency, PriceSeries>> = {};

  requiredCurrencies.forEach((required, index) => {
    const series = seriesQueries[index]?.data;

    if (series !== undefined) {
      seriesByCurrency[required] = series;
    }
  });

  const [usdSeries, eurSeries] = SUPPORTED_CURRENCIES.map(
    (supported) => seriesByCurrency[supported],
  );
  const headlineCurrency = valuation?.currency ?? currency;
  const prices = seriesByCurrency[headlineCurrency];
  const requiredSeriesReady = requiredCurrencies.every(
    (required) => seriesByCurrency[required] !== undefined,
  );
  const anySeriesPending = seriesQueries.some((query) => query.isPending);
  const anySeriesError = seriesQueries.some((query) => query.isError);
  const walletIds = useWalletIds();
  const chainState = useChainState(walletIds);
  const summaries = useWalletSummaries(walletIds ?? []);
  const unlinkedOutputs = useWalletUnlinkedOutputs();
  const data = useMemo(
    () =>
      events.data === undefined ||
      prices === undefined ||
      !requiredSeriesReady ||
      groups.data === undefined ||
      sources.data === undefined ||
      chainState.data === undefined ||
      summaries.data === undefined ||
      unlinkedOutputs.data === undefined
        ? undefined
        : derivePortfolioSnapshot(
            {
              events: events.data,
              prices,
              preference: currency,
              seriesByCurrency: {
                ...(usdSeries === undefined ? {} : { USD: usdSeries }),
                ...(eurSeries === undefined ? {} : { EUR: eurSeries }),
              },
              groups: groups.data,
              sources: sources.data,
              chainState: chainState.data,
              unlinkedOutputs: unlinkedOutputs.data,
              shortWalks: deriveWalletShortWalks(sources.data, summaries.data),
            },
            Date.now(),
          ),
    [
      events.data,
      prices,
      requiredSeriesReady,
      currency,
      usdSeries,
      eurSeries,
      groups.data,
      sources.data,
      chainState.data,
      summaries.data,
      unlinkedOutputs.data,
    ],
  );

  return {
    data,
    valuation,
    isEmpty: events.data !== undefined && events.data.length === 0,
    isPending:
      events.isPending ||
      anySeriesPending ||
      groups.isPending ||
      sources.isPending ||
      chainState.isPending ||
      summaries.isPending ||
      unlinkedOutputs.isPending,
    isError:
      events.isError ||
      anySeriesError ||
      groups.isError ||
      sources.isError ||
      chainState.isError ||
      summaries.isError ||
      unlinkedOutputs.isError,
    refetch: async () => {
      await Promise.all([
        events.refetch(),
        ...seriesQueries.map((query) => query.refetch()),
        groups.refetch(),
        sources.refetch(),
        chainState.refetch(),
        summaries.refetch(),
        unlinkedOutputs.refetch(),
      ]);
    },
  };
};
