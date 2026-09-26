import { useQuery } from "@tanstack/react-query";
import { apiClient, type Currency, QUERY_KEYS, unwrapApi } from "@/lib";

export const usePriceSeries = (currency: Currency) =>
  useQuery({
    queryKey: QUERY_KEYS.price.series(currency),
    queryFn: () =>
      unwrapApi(apiClient.api.v1.price.series.$get({ query: { currency } })),
  });
