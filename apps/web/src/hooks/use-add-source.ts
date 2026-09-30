import { useMutation, useQueryClient } from "@tanstack/react-query";
import { addSource, type NewSource, QUERY_KEYS } from "@/lib";

export const useAddSource = () => {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (input: NewSource) => addSource(input),
    onSuccess: () =>
      queryClient.invalidateQueries({ queryKey: QUERY_KEYS.sources.all }),
  });
};
