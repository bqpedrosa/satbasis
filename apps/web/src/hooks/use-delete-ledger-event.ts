import { useMutation } from "@tanstack/react-query";
import { deleteStoredLedgerEvent } from "@/lib/db";
import { useInvalidateLedger } from "./use-invalidate-ledger";

export const useDeleteLedgerEvent = () => {
  const invalidate = useInvalidateLedger();

  return useMutation({
    mutationFn: ({ id }: { id: string }) => deleteStoredLedgerEvent(id),
    onSuccess: (deleted) => (deleted ? invalidate() : undefined),
  });
};
