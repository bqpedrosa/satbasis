import { useMutation } from "@tanstack/react-query";
import { declareDisposalStoredLedgerEvent } from "@/lib/db";
import { useInvalidateLedger } from "./use-invalidate-ledger";

export const useDeclareDisposal = () => {
  const invalidate = useInvalidateLedger();

  return useMutation({
    mutationFn: ({ id }: { id: string }) =>
      declareDisposalStoredLedgerEvent(id),
    onSuccess: invalidate,
  });
};
