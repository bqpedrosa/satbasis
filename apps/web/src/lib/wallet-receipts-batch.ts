"use client";

import type { Currency, Source } from "@zk-sats/core";
import {
  recordWalletReceipts,
  sourceRepository,
  type WalletReceiptsOptions,
} from "./db";
import { getPreferences } from "./preferences-store";

export type WalletReceiptFailure = { sourceId: string; label: string };

type WalletSource = Pick<Source, "id" | "label">;

export const listWalletSources = async (): Promise<WalletSource[]> =>
  (await sourceRepository.listSources())
    .filter((source) => source.kind === "wallet")
    .map((source) => ({ id: source.id, label: source.label }));

type WalletReceiptsBatchOptions = {
  wallets: readonly WalletSource[];
  now: number;
  receipts?: (options: WalletReceiptsOptions) => Promise<number>;
  currency?: () => Currency;
};

export const runWalletReceiptsBatch = async ({
  wallets,
  now,
  receipts = recordWalletReceipts,
  currency = () => getPreferences().currency,
}: WalletReceiptsBatchOptions): Promise<WalletReceiptFailure[]> => {
  const settlementCurrency = currency();
  const failures: WalletReceiptFailure[] = [];

  for (const wallet of wallets) {
    try {
      await receipts({
        sourceId: wallet.id,
        sourceLabel: wallet.label,
        settlementCurrency,
        now,
      });
    } catch {
      failures.push({ sourceId: wallet.id, label: wallet.label });
    }
  }

  return failures;
};
