import { useMutation } from "@tanstack/react-query";
import { reassignStoredLedgerEvent } from "@/lib/db";
import { useInvalidateLedger } from "./use-invalidate-ledger";

export const useReassignLedgerEvent = () => {
  const invalidate = useInvalidateLedger();

  return useMutation({
    mutationFn: ({ id, sourceId }: { id: string; sourceId: string }) =>
      reassignStoredLedgerEvent(id, sourceId),
    onSuccess: (reassigned) => (reassigned === null ? undefined : invalidate()),
  });
};
