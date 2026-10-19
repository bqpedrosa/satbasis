import { useMutation, useQueryClient } from "@tanstack/react-query";
import type { ReceiptClassification } from "@zk-sats/core";
import { noteStorageWrite, QUERY_KEYS } from "@/lib";
import {
  classifyStoredLedgerEvent,
  pairStoredLedgerEvents,
  unpairStoredLedgerEvents,
} from "@/lib/db";

const useInvalidateLedger = () => {
  const queryClient = useQueryClient();

  return () => {
    void noteStorageWrite();

    return queryClient.invalidateQueries({ queryKey: QUERY_KEYS.ledger.all });
  };
};

export const usePairLedgerEvents = () => {
  const invalidate = useInvalidateLedger();

  return useMutation({
    mutationFn: ({
      id,
      counterpartId,
    }: {
      id: string;
      counterpartId: string;
    }) => pairStoredLedgerEvents(id, counterpartId),
    onSuccess: invalidate,
  });
};

export const useUnpairLedgerEvent = () => {
  const invalidate = useInvalidateLedger();

  return useMutation({
    mutationFn: ({ id }: { id: string }) => unpairStoredLedgerEvents(id),
    onSuccess: invalidate,
  });
};

export const useClassifyLedgerEvent = () => {
  const invalidate = useInvalidateLedger();

  return useMutation({
    mutationFn: ({
      id,
      classification,
      basisMinor,
    }: {
      id: string;
      classification: ReceiptClassification;
      basisMinor: number;
    }) => classifyStoredLedgerEvent(id, classification, basisMinor),
    onSuccess: invalidate,
  });
};
