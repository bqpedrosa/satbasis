import type { FxSeries } from "@satbasis/core";
import { useQuery } from "@tanstack/react-query";
import { apiClient, QUERY_KEYS, unwrapApi } from "@/lib";
import {
  appendFxSeries,
  isFxCacheFresh,
  readFxSeries,
  type StoredFxSeries,
} from "@/lib/db";

const FULL_HISTORY_START_DATE = "1999-01-01";

const toIsoDate = (timestamp: number): string =>
  new Date(timestamp).toISOString().slice(0, 10);

const toFxSeries = (row: StoredFxSeries): FxSeries => ({
  baseCurrency: row.baseCurrency,
  quoteCurrency: row.quoteCurrency,
  points: row.points,
});

const fxSeriesQueryOptions = () => ({
  queryKey: QUERY_KEYS.fx.series,
  retry: false as const,
  queryFn: async (): Promise<FxSeries> => {
    const stored = await readFxSeries("EUR", "USD");

    if (stored !== null && isFxCacheFresh(stored, Date.now())) {
      return toFxSeries(stored);
    }

    const lastPoint = stored?.points.at(-1);
    const startDate =
      lastPoint === undefined
        ? FULL_HISTORY_START_DATE
        : toIsoDate(lastPoint.timestamp);

    let fetched: FxSeries;

    try {
      fetched = await unwrapApi(
        apiClient.api.v1.fx.series.$get({
          query: {
            baseCurrency: "EUR" as const,
            quoteCurrency: "USD" as const,
            startDate,
          },
        }),
      );
    } catch (error) {
      if (stored !== null) {
        return toFxSeries(stored);
      }

      throw error;
    }

    return toFxSeries(await appendFxSeries(fetched, Date.now()));
  },
});

export const useFxSeries = () => useQuery(fxSeriesQueryOptions());
