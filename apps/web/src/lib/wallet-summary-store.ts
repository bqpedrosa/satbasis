"use client";

import { listAddresses, listCoverage, listUtxos } from "./db";
import {
  summariseWalletChainState,
  type WalletSummary,
} from "./wallet-summary";

export const readWalletSummaries = async (
  walletIds: readonly string[],
): Promise<Record<string, WalletSummary>> => {
  const entries = await Promise.all(
    walletIds.map(async (walletId) => {
      const [addresses, utxos, coverage] = await Promise.all([
        listAddresses(walletId),
        listUtxos(walletId),
        listCoverage(walletId),
      ]);

      return [
        walletId,
        summariseWalletChainState(addresses, utxos, coverage),
      ] as const;
    }),
  );

  return Object.fromEntries(entries);
};
