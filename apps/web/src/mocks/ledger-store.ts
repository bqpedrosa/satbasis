import {
  classifyLedgerReceipt,
  type LedgerEvent,
  type LedgerEventType,
  type LedgerOrder,
  paginateByCursor,
  pairLedgerEvents,
  type ReceiptClassification,
  unpairLedgerEvent,
} from "@zk-sats/core";
import { makeDemoLedgerEvents } from "@zk-sats/core/fixtures";

let events: LedgerEvent[] = makeDemoLedgerEvents();

export const resetLedgerStore = (): void => {
  events = makeDemoLedgerEvents();
};

export const clearLedgerStore = (): void => {
  events = [];
};

type ListStoredLedgerEventsParams = {
  cursor?: string | null;
  limit?: number;
  direction?: "forward" | "backward";
  order?: LedgerOrder;
  type?: LedgerEventType;
};

export const listStoredLedgerEvents = ({
  cursor = null,
  limit,
  direction = "forward",
  order = "desc",
  type,
}: ListStoredLedgerEventsParams = {}) => {
  const filtered =
    type === undefined ? events : events.filter((event) => event.type === type);
  const ordered = [...filtered].sort((left, right) =>
    order === "asc"
      ? left.occurredAt - right.occurredAt || left.id.localeCompare(right.id)
      : right.occurredAt - left.occurredAt || left.id.localeCompare(right.id),
  );

  return paginateByCursor(ordered, { cursor, limit, direction });
};

const findPair = (id: string, counterpartId: string): LedgerEvent[] =>
  events.filter((event) => event.id === id || event.id === counterpartId);

export const findStoredLedgerEvent = (id: string): LedgerEvent | null =>
  events.find((event) => event.id === id) ?? null;

export const pairStoredLedgerEvents = (
  id: string,
  counterpartId: string,
): LedgerEvent[] | null => {
  if (
    findStoredLedgerEvent(id) === null ||
    findStoredLedgerEvent(counterpartId) === null
  ) {
    return null;
  }

  events = pairLedgerEvents(events, id, counterpartId, Date.now());

  return findPair(id, counterpartId);
};

export const unpairStoredLedgerEvents = (id: string): LedgerEvent[] | null => {
  const target = findStoredLedgerEvent(id);

  if (target === null) {
    return null;
  }

  const counterpartId =
    target.type === "selfTransferOut" || target.type === "selfTransferIn"
      ? target.pairedEventId
      : null;
  events = unpairLedgerEvent(events, id, Date.now());

  return counterpartId === null ? [target] : findPair(id, counterpartId);
};

export const classifyStoredLedgerEvent = (
  id: string,
  classification: ReceiptClassification,
  basisMinor: number,
): LedgerEvent | null => {
  const target = findStoredLedgerEvent(id);

  if (target === null) {
    return null;
  }

  const updated = classifyLedgerReceipt(
    target,
    classification,
    basisMinor,
    Date.now(),
  );
  events = events.map((event) => (event.id === id ? updated : event));

  return updated;
};
