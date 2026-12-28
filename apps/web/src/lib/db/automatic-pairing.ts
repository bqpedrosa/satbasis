import { type LedgerEvent, produceAutomaticPairing } from "@satbasis/core";
import { db } from "./client";
import { ledgerRepository, listEvents, listGroups } from "./ledger-repository";

export const applyAutomaticPairing = async (
  now: number,
): Promise<LedgerEvent[]> => {
  const [events, groups] = await Promise.all([listEvents(), listGroups()]);
  const updates = produceAutomaticPairing({ events, groups, now });

  if (updates.length === 0) {
    return [];
  }

  await db.transaction("rw", db.events, async () => {
    await ledgerRepository.upsertEvents(updates);
  });

  return updates;
};
