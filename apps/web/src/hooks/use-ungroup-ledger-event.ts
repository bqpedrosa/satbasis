import { useMutation } from "@tanstack/react-query";
import { ungroupStoredLedgerEvents } from "@/lib/db";
import { useInvalidateLedger } from "./use-invalidate-ledger";

export const useUngroupLedgerEvent = () => {
  const invalidate = useInvalidateLedger();

  return useMutation({
    mutationFn: ({ groupId }: { groupId: string }) =>
      ungroupStoredLedgerEvents(groupId),
    onSuccess: invalidate,
  });
};
