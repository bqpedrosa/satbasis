import type { Page } from "@playwright/test";
import { readStoreRows } from "./indexed-db";

export const countAddressRowsForWallet = async (
  page: Page,
  walletId: string,
): Promise<number> => {
  const rows = await readStoreRows<{ walletId: string }>(page, "addresses");

  return rows.filter((row) => row.walletId === walletId).length;
};
