import { useQuery } from "@tanstack/react-query";
import { QUERY_KEYS } from "@/lib";
import { readWalletSummaries } from "@/lib/wallet-summary";

export const useWalletSummaries = (walletIds: readonly string[]) =>
  useQuery({
    queryKey: QUERY_KEYS.wallets.summaries(walletIds),
    queryFn: async () => readWalletSummaries(walletIds),
    enabled: walletIds.length > 0,
  });
