import { useQuery } from "@tanstack/react-query";
import { QUERY_KEYS } from "@/lib";
import { ledgerRepository } from "@/lib/db";

type SourceEventCount =
  | { status: "checking" }
  | { status: "failed"; retry: () => void }
  | { status: "settled"; count: number };

export const useSourceEventCount = (sourceId: string): SourceEventCount => {
  const eventCount = useQuery({
    queryKey: QUERY_KEYS.ledger.sourceEventCount(sourceId),
    queryFn: async () => {
      const events = await ledgerRepository.listEvents();

      return events.filter((event) => event.sourceId === sourceId).length;
    },
    staleTime: 0,
    refetchOnMount: "always",
  });

  if (!eventCount.isFetchedAfterMount || eventCount.isFetching) {
    return { status: "checking" };
  }

  if (eventCount.isSuccess) {
    return { status: "settled", count: eventCount.data };
  }

  return { status: "failed", retry: () => void eventCount.refetch() };
};
