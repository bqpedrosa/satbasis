import { useMutation, useQueryClient } from "@tanstack/react-query";
import { noteStorageWrite, QUERY_KEYS } from "@/lib";
import { addSource, type NewSource } from "@/lib/sources-store";

export const useAddSource = () => {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (input: NewSource) => addSource(input),
    onSuccess: () => {
      void noteStorageWrite();

      return queryClient.invalidateQueries({
        queryKey: QUERY_KEYS.sources.all,
      });
    },
  });
};
