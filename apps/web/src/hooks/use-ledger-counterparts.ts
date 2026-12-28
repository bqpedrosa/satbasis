import {
  claimedEventIds,
  isTransfer,
  type LedgerEvent,
  type TransferGroup,
} from "@satbasis/core";
import { useQuery } from "@tanstack/react-query";
import { QUERY_KEYS } from "@/lib";
import { getEvent } from "@/lib/db";

const EMPTY_COUNTERPARTS: ReadonlyMap<string, LedgerEvent> = new Map();

export const useLedgerCounterparts = (
  events: readonly LedgerEvent[],
  groups: readonly TransferGroup[],
): ReadonlyMap<string, LedgerEvent> => {
  const pageIds = new Set(events.map((event) => event.id));
  const claimed = claimedEventIds(groups);
  const ids = [
    ...new Set(
      events.flatMap((event) =>
        isTransfer(event) &&
        event.pairedEventId !== null &&
        !pageIds.has(event.pairedEventId) &&
        !claimed.has(event.id)
          ? [event.pairedEventId]
          : [],
      ),
    ),
  ].sort();
  const query = useQuery({
    queryKey: QUERY_KEYS.ledger.counterparts(ids),
    queryFn: async () => {
      const fetched = await Promise.all(ids.map((id) => getEvent(id)));

      return new Map(
        fetched.flatMap((event) =>
          event === undefined ? [] : [[event.id, event] as const],
        ),
      );
    },
    enabled: ids.length > 0,
  });

  return query.data ?? EMPTY_COUNTERPARTS;
};
