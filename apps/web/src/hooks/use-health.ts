import { useQuery } from "@tanstack/react-query";
import { apiClient, unwrapApi } from "@/lib";

export const HEALTH_QUERY_KEY = ["health"] as const;

export const useHealth = () =>
  useQuery({
    queryKey: HEALTH_QUERY_KEY,
    queryFn: async () => unwrapApi(apiClient.api.v1.health.$get({ query: {} })),
  });
