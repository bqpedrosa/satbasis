import { useMutation, useQueryClient } from "@tanstack/react-query";
import { QUERY_KEYS, removeSource } from "@/lib";

export const useRemoveSource = () => {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async ({ id }: { id: string }) => removeSource(id),
    onSuccess: () =>
      queryClient.invalidateQueries({ queryKey: QUERY_KEYS.sources.all }),
  });
};
