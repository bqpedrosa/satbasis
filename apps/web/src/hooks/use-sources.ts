import { useQuery } from "@tanstack/react-query";
import { QUERY_KEYS } from "@/lib";
import { listSources } from "@/lib/sources-store";

export const useSources = () =>
  useQuery({
    queryKey: QUERY_KEYS.sources.all,
    queryFn: async () => listSources(),
  });
