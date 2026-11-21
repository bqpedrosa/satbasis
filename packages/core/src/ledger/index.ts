import type {
  LedgerEvent,
  ReceiptClassification,
  TransferEvent,
} from "../contract";

export {
  decodeLedgerEventCursor,
  encodeLedgerEventCursor,
  type LedgerEventCursor,
} from "./cursor";
export {
  LEDGER_EVENT_ID_NAMESPACE,
  type LedgerEventIdNamespace,
  makeLedgerEventId,
} from "./id";
export {
  type LedgerMergeOutcome,
  type LedgerMergeResult,
  mergeImportedEvent,
  mergeImportedEvents,
} from "./merge";
export type {
  DepositRepository,
  LedgerEventQuery,
  LedgerRepository,
} from "./repository";

export const isTransfer = (event: LedgerEvent): event is TransferEvent =>
  event.type === "selfTransferOut" || event.type === "selfTransferIn";

export const pairLedgerEvents = (
  events: readonly LedgerEvent[],
  eventId: string,
  counterpartId: string,
  now: number,
): LedgerEvent[] => {
  if (eventId === counterpartId) {
    return [...events];
  }

  const target = events.find((event) => event.id === eventId);
  const counterpart = events.find((event) => event.id === counterpartId);

  if (
    target === undefined ||
    counterpart === undefined ||
    !isTransfer(target) ||
    !isTransfer(counterpart) ||
    target.pairedEventId !== null ||
    counterpart.pairedEventId !== null
  ) {
    return [...events];
  }

  const linkedIds = new Set([eventId, counterpartId]);

  return events.map((event) =>
    linkedIds.has(event.id) && isTransfer(event)
      ? {
          ...event,
          pairingStatus: "paired",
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

  if (
    target === undefined ||
    !isTransfer(target) ||
    target.pairedEventId === null
  ) {
    return [...events];
  }

  const linkedIds = new Set([eventId, target.pairedEventId]);

  return events.map((event) =>
    linkedIds.has(event.id) && isTransfer(event)
      ? {
          ...event,
          pairingStatus: "unpaired",
          pairedEventId: null,
          updatedAt: now,
        }
      : event,
  );
};

export const classifyLedgerReceipt = (
  event: LedgerEvent,
  classification: ReceiptClassification,
  basisMinor: number,
  now: number,
): LedgerEvent => {
  if (event.type !== "unknownBasisAcquisition") {
    return event;
  }

  return {
    ...event,
    type: "acquisition",
    classification,
    basisProvenance: "user",
    amountMinor: basisMinor,
    updatedAt: now,
  };
};
