import { useMutation } from "@tanstack/react-query";
import { groupStoredLedgerEvents } from "@/lib/db";
import { useInvalidateLedger } from "./use-invalidate-ledger";

export const useGroupLedgerEvents = () => {
  const invalidate = useInvalidateLedger();

  return useMutation({
    mutationFn: ({
      outflowIds,
      inflowIds,
    }: {
      outflowIds: readonly string[];
      inflowIds: readonly string[];
    }) => groupStoredLedgerEvents(outflowIds, inflowIds),
    onSuccess: invalidate,
  });
};
