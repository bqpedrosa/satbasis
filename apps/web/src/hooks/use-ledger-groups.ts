import { useQuery } from "@tanstack/react-query";
import { QUERY_KEYS } from "@/lib";
import { listGroups } from "@/lib/db";

export const useLedgerGroups = () => {
  const query = useQuery({
    queryKey: QUERY_KEYS.ledger.groups,
    queryFn: listGroups,
  });

  return {
    groups: query.data ?? [],
    isPending: query.isPending,
  };
};
