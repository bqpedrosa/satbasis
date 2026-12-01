import { useQuery } from "@tanstack/react-query";
import { QUERY_KEYS } from "@/lib";
import { readWalletSummaries } from "@/lib/wallet-summary-store";

export const useWalletSummaries = (walletIds: readonly string[]) =>
  useQuery({
    queryKey: QUERY_KEYS.wallets.summaries(walletIds),
    queryFn: async () => readWalletSummaries(walletIds),
  });
