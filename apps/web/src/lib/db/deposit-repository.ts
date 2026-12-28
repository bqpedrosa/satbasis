import type { DepositRepository, StrikeCsvDeposit } from "@satbasis/core";
import { db } from "./client";

export const upsertDeposits = async (
  deposits: readonly StrikeCsvDeposit[],
): Promise<void> => {
  await db.deposits.bulkPut([...deposits]);
};

export const listDeposits = async (): Promise<readonly StrikeCsvDeposit[]> =>
  db.deposits.toArray();

export const clearDeposits = async (): Promise<void> => {
  await db.deposits.clear();
};

export const depositRepository: DepositRepository = {
  upsertDeposits,
  listDeposits,
};
