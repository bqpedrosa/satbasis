import { useMutation, useQueryClient } from "@tanstack/react-query";
import type { ReceiptClassification } from "@zk-sats/core";
import { apiClient, QUERY_KEYS, unwrapApi } from "@/lib";

const useInvalidateLedger = () => {
  const queryClient = useQueryClient();

  return () =>
    queryClient.invalidateQueries({ queryKey: QUERY_KEYS.ledger.all });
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
    }) =>
      unwrapApi(
        apiClient.api.v1.ledger.events[":id"].pair.$post({
          param: { id },
          json: { counterpartId },
        }),
      ),
    onSuccess: invalidate,
  });
};

export const useUnpairLedgerEvent = () => {
  const invalidate = useInvalidateLedger();

  return useMutation({
    mutationFn: ({ id }: { id: string }) =>
      unwrapApi(
        apiClient.api.v1.ledger.events[":id"].pair.$delete({
          param: { id },
        }),
      ),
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
    }) =>
      unwrapApi(
        apiClient.api.v1.ledger.events[":id"].classification.$patch({
          param: { id },
          json: { classification, basisMinor },
        }),
      ),
    onSuccess: invalidate,
  });
};
