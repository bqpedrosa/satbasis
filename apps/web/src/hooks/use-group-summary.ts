import {
  computeLots,
  FIFO_LOT_STRATEGY,
  type MovementSummary,
} from "@satbasis/core";
import { useQuery } from "@tanstack/react-query";
import { QUERY_KEYS } from "@/lib";
import { listEvents, listGroups } from "@/lib/db";

const readSummary = async (
  groupId: string,
): Promise<MovementSummary | null> => {
  const [events, groups] = await Promise.all([listEvents(), listGroups()]);
  const lots = computeLots(events, FIFO_LOT_STRATEGY, groups);

  return (
    lots.movements.find((movement) => movement.groupId === groupId) ?? null
  );
};

export const useGroupSummary = (groupId: string | null) => {
  const query = useQuery({
    queryKey: QUERY_KEYS.ledger.groupSummary(groupId ?? "none"),
    queryFn: () => readSummary(groupId ?? ""),
    enabled: groupId !== null,
  });

  return {
    summary: query.data ?? null,
    isPending: query.isPending,
  };
};
