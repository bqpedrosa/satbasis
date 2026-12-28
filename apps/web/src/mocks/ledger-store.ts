import { makeDemoLedgerEvents } from "@satbasis/core/fixtures";
import { ledgerRepository } from "@/lib/db";

export const resetLedgerStore = async (): Promise<void> => {
  await ledgerRepository.clear();
  await ledgerRepository.upsertEvents(makeDemoLedgerEvents());
};
