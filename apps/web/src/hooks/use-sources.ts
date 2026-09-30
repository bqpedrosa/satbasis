import { useQuery } from "@tanstack/react-query";
import { listSources, QUERY_KEYS } from "@/lib";

export const useSources = () =>
  useQuery({
    queryKey: QUERY_KEYS.sources.all,
    queryFn: async () => listSources(),
  });
