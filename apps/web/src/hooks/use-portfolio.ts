import { useQuery } from "@tanstack/react-query";
import { apiClient, type Currency, QUERY_KEYS, unwrapApi } from "@/lib";

export const usePortfolio = (currency: Currency) =>
  useQuery({
    queryKey: QUERY_KEYS.portfolio.snapshot(currency),
    queryFn: () =>
      unwrapApi(apiClient.api.v1.portfolio.$get({ query: { currency } })),
  });
