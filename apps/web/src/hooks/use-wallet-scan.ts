import type { WalletScan } from "@satbasis/core";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { QUERY_KEYS } from "@/lib";
import { runWalletScan, type WalletScanRunResult } from "@/lib/wallet-scan-run";

type WalletScanVariables = {
  sourceId: string;
  extend: boolean;
};

export const useWalletScan = () => {
  const queryClient = useQueryClient();
  const [progress, setProgress] = useState<Record<string, WalletScan>>({});
  const [results, setResults] = useState<Record<string, WalletScanRunResult>>(
    {},
  );

  const mutation = useMutation({
    mutationFn: ({ sourceId, extend }: WalletScanVariables) =>
      runWalletScan({
        walletId: sourceId,
        extend,
        onProgress: (scan) => {
          setProgress((current) => ({ ...current, [sourceId]: scan }));
        },
      }),
    onSuccess: (result, { sourceId }) => {
      setResults((current) => ({ ...current, [sourceId]: result }));
      setProgress((current) => {
        const remaining = { ...current };

        delete remaining[sourceId];

        return remaining;
      });
    },
    onSettled: async () => {
      await queryClient.invalidateQueries({
        queryKey: QUERY_KEYS.ledger.all,
      });
      await queryClient.invalidateQueries({
        queryKey: QUERY_KEYS.sources.all,
      });
      await queryClient.invalidateQueries({
        queryKey: QUERY_KEYS.wallets.all,
      });
    },
  });

  return {
    scan: mutation.mutate,
    isScanning: (sourceId: string): boolean =>
      mutation.isPending && mutation.variables?.sourceId === sourceId,
    progress: (sourceId: string): WalletScan | null =>
      progress[sourceId] ?? null,
    result: (sourceId: string): WalletScanRunResult | null =>
      results[sourceId] ?? null,
  };
};
