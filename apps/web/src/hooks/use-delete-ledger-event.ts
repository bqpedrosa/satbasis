import type { LedgerEvent } from "@satbasis/core";
import { useMutation } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import {
  subscribeToLocalDataCleared,
  subscribeToLocalDataRestored,
} from "@/lib";
import { deleteStoredLedgerEvent, restoreStoredLedgerEvent } from "@/lib/db";
import { useInvalidateLedger } from "./use-invalidate-ledger";

export const useDeleteLedgerEvent = () => {
  const invalidate = useInvalidateLedger();
  const [deletedEvent, setDeletedEvent] = useState<LedgerEvent | null>(null);
  const [undoRefused, setUndoRefused] = useState(false);

  useEffect(() => {
    const endWindow = () => {
      setDeletedEvent(null);
      setUndoRefused(false);
    };
    const unsubscribeCleared = subscribeToLocalDataCleared(endWindow);
    const unsubscribeRestored = subscribeToLocalDataRestored(endWindow);

    return () => {
      unsubscribeCleared();
      unsubscribeRestored();
    };
  }, []);

  const deleteMutation = useMutation({
    mutationFn: ({ id }: { id: string }) => deleteStoredLedgerEvent(id),
    onSuccess: (captured) => {
      if (captured !== null) {
        setDeletedEvent(captured);
        setUndoRefused(false);
        invalidate();
      }
    },
  });

  const undoMutation = useMutation({
    mutationFn: (event: LedgerEvent) => restoreStoredLedgerEvent(event),
    onSuccess: (restored, event) => {
      if (restored !== null) {
        setDeletedEvent((current) =>
          current?.id === event.id ? null : current,
        );
        setUndoRefused(false);
        invalidate();
      } else {
        setUndoRefused(true);
      }
    },
  });

  const handleDelete = (id: string): void => {
    deleteMutation.mutate({ id });
  };

  const handleUndo = (): void => {
    if (deletedEvent !== null) {
      undoMutation.mutate(deletedEvent);
    }
  };

  return {
    deletedEvent,
    undoRefused,
    handleDelete,
    handleUndo,
    isUndoPending: undoMutation.isPending,
    deleteMutation,
  };
};
