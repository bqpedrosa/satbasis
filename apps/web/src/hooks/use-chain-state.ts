import { useQuery } from "@tanstack/react-query";
import { QUERY_KEYS } from "@/lib";
import { listUtxos } from "@/lib/db";

export const useChainState = (walletIds: readonly string[] | undefined) =>
  useQuery({
    queryKey: QUERY_KEYS.wallets.chainState(walletIds ?? []),
    queryFn: async () =>
      (
        await Promise.all(
          (walletIds ?? []).map((walletId) => listUtxos(walletId)),
        )
      ).flat(),
    enabled: walletIds !== undefined,
  });
