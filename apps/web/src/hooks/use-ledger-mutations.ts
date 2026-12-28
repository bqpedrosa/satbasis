import type { ReceiptClassification } from "@satbasis/core";
import { useMutation } from "@tanstack/react-query";
import {
  classifyStoredLedgerEvent,
  pairStoredLedgerEvents,
  unpairStoredLedgerEvents,
} from "@/lib/db";
import { useInvalidateLedger } from "./use-invalidate-ledger";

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
