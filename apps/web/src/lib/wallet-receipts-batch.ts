"use client";

import type { Currency, Source, WalletDescriptorRecord } from "@satbasis/core";
import {
  recordWalletReceipts,
  sourceRepository,
  type WalletReceiptsOptions,
} from "./db";
import { readValuationCurrency } from "./valuation-currency";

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
  currency?: () => Currency | Promise<Currency>;
  descriptors?: () => Promise<readonly WalletDescriptorRecord[]>;
};

export const runWalletReceiptsBatch = async ({
  wallets,
  now,
  receipts = recordWalletReceipts,
  currency = readValuationCurrency,
  descriptors = () => sourceRepository.listWalletDescriptors(),
}: WalletReceiptsBatchOptions): Promise<WalletReceiptFailure[]> => {
  const settlementCurrency = await currency();
  const failures: WalletReceiptFailure[] = [];
  let walletSources: readonly WalletDescriptorRecord[];

  try {
    walletSources = await descriptors();
  } catch {
    return wallets.map((wallet) => ({
      sourceId: wallet.id,
      label: wallet.label,
    }));
  }

  for (const wallet of wallets) {
    try {
      await receipts({
        sourceId: wallet.id,
        sourceLabel: wallet.label,
        settlementCurrency,
        now,
        walletSources,
      });
    } catch {
      failures.push({ sourceId: wallet.id, label: wallet.label });
    }
  }

  return failures;
};
