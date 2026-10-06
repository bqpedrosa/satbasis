import type { LedgerEvent, ReceiptClassification } from "../contract";

export { makeLedgerEventId } from "./id";

export const pairLedgerEvents = (
  events: readonly LedgerEvent[],
  eventId: string,
  counterpartId: string,
  now: number,
): LedgerEvent[] => {
  if (eventId === counterpartId) {
    return [...events];
  }

  const linkedIds = new Set([eventId, counterpartId]);

  return events.map((event) =>
    linkedIds.has(event.id)
      ? {
          ...event,
          pairedEventId: event.id === eventId ? counterpartId : eventId,
          updatedAt: now,
        }
      : event,
  );
};

export const unpairLedgerEvent = (
  events: readonly LedgerEvent[],
  eventId: string,
  now: number,
): LedgerEvent[] => {
  const target = events.find((event) => event.id === eventId);

  if (target?.pairedEventId == null) {
    return [...events];
  }

  const linkedIds = new Set([eventId, target.pairedEventId]);

  return events.map((event) =>
    linkedIds.has(event.id)
      ? { ...event, pairedEventId: null, updatedAt: now }
      : event,
  );
};

export const classifyLedgerReceipt = (
  event: LedgerEvent,
  classification: ReceiptClassification,
  basisMinor: number,
  now: number,
): LedgerEvent => ({
  ...event,
  type: "acquisition",
  classification,
  basisProvenance: "user",
  amountMinor: basisMinor,
  updatedAt: now,
});
