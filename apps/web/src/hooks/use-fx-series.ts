import { type QueryFunctionContext, useQuery } from "@tanstack/react-query";
import type { FxSeries } from "@zk-sats/core";
import { apiClient, QUERY_KEYS, unwrapApi } from "@/lib";

const FULL_HISTORY_START_DATE = "1999-01-01";

const toIsoDate = (timestamp: number): string =>
  new Date(timestamp).toISOString().slice(0, 10);

const appendFxPoints = (cached: FxSeries, fetched: FxSeries): FxSeries => {
  const cachedTimestamps = new Set(
    cached.points.map((point) => point.timestamp),
  );
  const appended = fetched.points.filter(
    (point) => !cachedTimestamps.has(point.timestamp),
  );

  return {
    baseCurrency: cached.baseCurrency,
    quoteCurrency: cached.quoteCurrency,
    points: [...cached.points, ...appended].sort(
      (a, b) => a.timestamp - b.timestamp,
    ),
  };
};

const fxSeriesQueryOptions = () => ({
  queryKey: QUERY_KEYS.fx.series,
  retry: false as const,
  queryFn: async ({ client }: QueryFunctionContext): Promise<FxSeries> => {
    const cached = client.getQueryData<FxSeries>(QUERY_KEYS.fx.series);
    const lastPoint = cached?.points.at(-1);
    const startDate =
      lastPoint === undefined
        ? FULL_HISTORY_START_DATE
        : toIsoDate(lastPoint.timestamp);

    try {
      const fetched = await unwrapApi(
        apiClient.api.v1.fx.series.$get({
          query: {
            baseCurrency: "EUR" as const,
            quoteCurrency: "USD" as const,
            startDate,
          },
        }),
      );

      return cached === undefined ? fetched : appendFxPoints(cached, fetched);
    } catch (error) {
      if (cached !== undefined) {
        return cached;
      }

      throw error;
    }
  },
});

export const useFxSeries = () => useQuery(fxSeriesQueryOptions());
