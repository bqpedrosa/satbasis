import { useQueryClient } from "@tanstack/react-query";
import { noteStorageWrite, QUERY_KEYS } from "@/lib";

export const useInvalidateLedger = () => {
  const queryClient = useQueryClient();

  return () => {
    void noteStorageWrite();

    return queryClient.invalidateQueries({ queryKey: QUERY_KEYS.ledger.all });
  };
};
