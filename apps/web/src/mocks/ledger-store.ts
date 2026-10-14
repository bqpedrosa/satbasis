import {
  classifyLedgerReceipt,
  type LedgerEvent,
  type LedgerEventType,
  type LedgerOrder,
  pairLedgerEvents,
  type ReceiptClassification,
  unpairLedgerEvent,
} from "@zk-sats/core";
import { makeDemoLedgerEvents } from "@zk-sats/core/fixtures";
import { ledgerRepository } from "@/lib/db";

type ListStoredLedgerEventsParams = {
  cursor?: string | null;
  limit?: number;
  direction?: "forward" | "backward";
  order?: LedgerOrder;
  type?: LedgerEventType;
};

export const resetLedgerStore = async (): Promise<void> => {
  await ledgerRepository.clear();
  await ledgerRepository.upsertEvents(makeDemoLedgerEvents());
};

export const listStoredLedgerEvents = (
  params: ListStoredLedgerEventsParams = {},
) => ledgerRepository.queryEvents(params);

const readEvents = (): Promise<readonly LedgerEvent[]> =>
  ledgerRepository.listEvents();

const selectByIds = (
  events: readonly LedgerEvent[],
  ids: readonly string[],
): LedgerEvent[] => events.filter((event) => ids.includes(event.id));

export const findStoredLedgerEvent = async (
  id: string,
): Promise<LedgerEvent | null> =>
  (await readEvents()).find((event) => event.id === id) ?? null;

export const pairStoredLedgerEvents = async (
  id: string,
  counterpartId: string,
): Promise<LedgerEvent[] | null> => {
  const events = await readEvents();

  if (
    !events.some((event) => event.id === id) ||
    !events.some((event) => event.id === counterpartId)
  ) {
    return null;
  }

  const updated = pairLedgerEvents(events, id, counterpartId, Date.now());
  await ledgerRepository.upsertEvents(updated);

  return selectByIds(updated, [id, counterpartId]);
};

export const unpairStoredLedgerEvents = async (
  id: string,
): Promise<LedgerEvent[] | null> => {
  const events = await readEvents();
  const target = events.find((event) => event.id === id);

  if (target === undefined) {
    return null;
  }

  const counterpartId =
    target.type === "selfTransferOut" || target.type === "selfTransferIn"
      ? target.pairedEventId
      : null;
  const updated = unpairLedgerEvent(events, id, Date.now());
  await ledgerRepository.upsertEvents(updated);

  return selectByIds(
    updated,
    counterpartId === null ? [id] : [id, counterpartId],
  );
};

export const classifyStoredLedgerEvent = async (
  id: string,
  classification: ReceiptClassification,
  basisMinor: number,
): Promise<LedgerEvent | null> => {
  const target = await findStoredLedgerEvent(id);

  if (target === null) {
    return null;
  }

  const updated = classifyLedgerReceipt(
    target,
    classification,
    basisMinor,
    Date.now(),
  );
  await ledgerRepository.upsertEvents([updated]);

  return updated;
};
