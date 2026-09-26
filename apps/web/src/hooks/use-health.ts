import { useQuery } from "@tanstack/react-query";
import { apiClient, QUERY_KEYS, unwrapApi } from "@/lib";

export const useHealth = () =>
  useQuery({
    queryKey: QUERY_KEYS.health.all,
    queryFn: async () => unwrapApi(apiClient.api.v1.health.$get({ query: {} })),
  });
