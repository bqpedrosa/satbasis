import { useQuery } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import {
  QUERY_KEYS,
  subscribeToLocalDataCleared,
  subscribeToLocalDataRestored,
} from "@/lib";
import { listDeletedEvents } from "@/lib/db";

export const useDeletedEvents = () => {
  const [revision, setRevision] = useState(0);
  const query = useQuery({
    queryKey: [...QUERY_KEYS.ledger.deletedEventRecords, revision],
    queryFn: listDeletedEvents,
  });

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const reread = () => {
      if (timer !== undefined) {
        clearTimeout(timer);
      }
      timer = setTimeout(() => {
        setRevision((current) => current + 1);
      }, 0);
    };
    const unsubscribeCleared = subscribeToLocalDataCleared(reread);
    const unsubscribeRestored = subscribeToLocalDataRestored(reread);

    return () => {
      if (timer !== undefined) {
        clearTimeout(timer);
      }
      unsubscribeCleared();
      unsubscribeRestored();
    };
  }, []);

  return {
    data: query.data,
    isPending: query.isPending,
    isError: query.isError,
    refetch: query.refetch,
  };
};
