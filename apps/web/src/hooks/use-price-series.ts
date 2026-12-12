import { useQuery } from "@tanstack/react-query";
import { apiClient, type Currency, QUERY_KEYS, unwrapApi } from "@/lib";
import {
  isPriceCacheFresh,
  readPriceSeries,
  type StoredPriceSeries,
  savePriceSeries,
} from "@/lib/db";

export const priceSeriesQueryOptions = (currency: Currency) => ({
  queryKey: QUERY_KEYS.price.series(currency),
  queryFn: async (): Promise<StoredPriceSeries> => {
    const stored = await readPriceSeries(currency);

    if (stored !== null && isPriceCacheFresh(stored, Date.now())) {
      return stored;
    }

    let response: StoredPriceSeries;

    try {
      const fetched = await unwrapApi(
        apiClient.api.v1.price.series.$get({ query: { currency } }),
      );

      response = {
        currency: fetched.currency,
        points: fetched.points,
        fetchedAt: Date.now(),
        spotTimestamp: fetched.spotTimestamp,
      };
    } catch (error) {
      if (stored !== null) {
        return stored;
      }

      throw error;
    }

    await savePriceSeries(response).catch(() => undefined);

    return response;
  },
});

export const usePriceSeries = (currency: Currency) =>
  useQuery(priceSeriesQueryOptions(currency));
