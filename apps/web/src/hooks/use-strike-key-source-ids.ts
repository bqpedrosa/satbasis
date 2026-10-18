import { useQuery } from "@tanstack/react-query";
import { QUERY_KEYS } from "@/lib";
import { listStrikeKeySourceIds } from "@/lib/db";

export const useStrikeKeySourceIds = () =>
  useQuery({
    queryKey: QUERY_KEYS.strikeKeys.all,
    queryFn: async () => [...(await listStrikeKeySourceIds())],
  });
