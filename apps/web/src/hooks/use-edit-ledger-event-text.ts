import { useMutation } from "@tanstack/react-query";
import { setStoredLedgerEventText } from "@/lib/db";
import { useInvalidateLedger } from "./use-invalidate-ledger";

export const useEditLedgerEventText = () => {
  const invalidate = useInvalidateLedger();

  return useMutation({
    mutationFn: ({
      id,
      note,
      counterparty,
    }: {
      id: string;
      note: string | null;
      counterparty: string | null;
    }) => setStoredLedgerEventText(id, { note, counterparty }),
    onSuccess: (updated) => (updated === null ? undefined : invalidate()),
  });
};
