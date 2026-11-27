import { useQuery } from "@tanstack/react-query";
import { useMemo } from "react";
import { deriveWalletUnlinkedOutputs, QUERY_KEYS } from "@/lib";
import { listDeletedEvents, listEvents } from "@/lib/db";
import { useChainState } from "./use-chain-state";
import { useSources } from "./use-sources";
import { useWalletIds } from "./use-wallet-ids";

export const useWalletUnlinkedOutputs = () => {
  const sources = useSources();
  const chainState = useChainState(useWalletIds());
  const events = useQuery({
    queryKey: QUERY_KEYS.ledger.allEvents,
    queryFn: listEvents,
  });
  const deletedEvents = useQuery({
    queryKey: QUERY_KEYS.ledger.deletedEvents,
    queryFn: async () => (await listDeletedEvents()).map((mark) => mark.id),
  });

  const data = useMemo(
    () =>
      sources.data === undefined ||
      chainState.data === undefined ||
      events.data === undefined ||
      deletedEvents.data === undefined
        ? undefined
        : deriveWalletUnlinkedOutputs({
            sources: sources.data,
            events: events.data,
            chainState: chainState.data,
            deletedEventIds: deletedEvents.data,
          }),
    [sources.data, chainState.data, events.data, deletedEvents.data],
  );

  return {
    data,
    isPending:
      sources.isPending ||
      chainState.isPending ||
      events.isPending ||
      deletedEvents.isPending,
    isError:
      sources.isError ||
      chainState.isError ||
      events.isError ||
      deletedEvents.isError,
    refetch: () => deletedEvents.refetch(),
  };
};
