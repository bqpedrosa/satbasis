import { useMutation, useQueryClient } from "@tanstack/react-query";
import { noteStorageWrite, QUERY_KEYS } from "@/lib";
import { removeSource } from "@/lib/sources-store";

export const useRemoveSource = () => {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async ({ id }: { id: string }) => removeSource(id),
    onSuccess: async () => {
      void noteStorageWrite();
      await queryClient.invalidateQueries({ queryKey: QUERY_KEYS.sources.all });
      await queryClient.invalidateQueries({
        queryKey: QUERY_KEYS.strikeKeys.all,
      });
      await queryClient.invalidateQueries({
        queryKey: QUERY_KEYS.statements.all,
      });
      await queryClient.invalidateQueries({ queryKey: QUERY_KEYS.wallets.all });
    },
  });
};
