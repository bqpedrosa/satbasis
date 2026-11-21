import { useQuery } from "@tanstack/react-query";
import { QUERY_KEYS } from "@/lib";
import { ledgerRepository } from "@/lib/db";

export const useSourceEventCount = (sourceId: string) => {
  const eventCount = useQuery({
    queryKey: QUERY_KEYS.ledger.sourceEventCount(sourceId),
    queryFn: async () => {
      const events = await ledgerRepository.listEvents();

      return events.filter((event) => event.sourceId === sourceId).length;
    },
    staleTime: 0,
    refetchOnMount: "always",
  });

  const isSettled =
    eventCount.isFetchedAfterMount &&
    eventCount.isSuccess &&
    !eventCount.isFetching;

  return { count: isSettled ? eventCount.data : undefined };
};
