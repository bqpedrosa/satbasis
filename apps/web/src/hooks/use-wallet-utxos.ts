import { useQuery } from "@tanstack/react-query";
import { deriveWalletUtxos, QUERY_KEYS } from "@/lib";
import { listAddresses, listUtxos } from "@/lib/db";

export const useWalletUtxos = (walletId: string) =>
  useQuery({
    queryKey: QUERY_KEYS.wallets.utxos(walletId),
    queryFn: async () => {
      const [addresses, utxos] = await Promise.all([
        listAddresses(walletId),
        listUtxos(walletId),
      ]);

      return deriveWalletUtxos(addresses, utxos);
    },
  });
