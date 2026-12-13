import type {
  LedgerEvent,
  ReceiptClassification,
  Source,
  TransferEvent,
} from "../contract";
import { readMovement } from "./group";
import type { LedgerMergeOutcome } from "./merge";

export {
  decodeLedgerEventCursor,
  encodeLedgerEventCursor,
  type LedgerEventCursor,
} from "./cursor";
export {
  type DeletedEvent,
  deletedEventSchema,
} from "./deletion";
export {
  type ApplicableGroup,
  claimedEventIds,
  compareLedgerEvents,
  effectiveFeeSats,
  feeReadingOutflowIds,
  groupIdOfMembers,
  groupLedgerEvents,
  isOpenInflow,
  isOpenOutflow,
  movedSatsOf,
  planMovement,
  readMovement,
  resolveGroups,
  type TransferGroup,
  transferGroupSchema,
  ungroupLedgerEvents,
} from "./group";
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
  LedgerEventPageQuery,
  LedgerEventPageResult,
  LedgerEventQuery,
  LedgerRepository,
  StatementRepository,
} from "./repository";
export {
  STATEMENT_FORMATS,
  type StatementFormat,
  type StatementKey,
  type StatementPeriod,
  type StatementRecord,
  statementRecordSchema,
} from "./statement";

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
    target.type === counterpart.type ||
    target.pairedEventId !== null ||
    counterpart.pairedEventId !== null
  ) {
    return [...events];
  }

  if (readMovement([target, counterpart]).outcome === "refused") {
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
          pairingStatus: "dismissed",
          pairedEventId: null,
          updatedAt: now,
        }
      : event,
  );
};

export const declareLedgerDisposal = (
  events: readonly LedgerEvent[],
  eventId: string,
  now: number,
): LedgerEvent[] => {
  const target = events.find((event) => event.id === eventId);

  if (
    target === undefined ||
    target.type !== "selfTransferOut" ||
    target.pairingStatus !== "pending" ||
    target.pairedEventId !== null
  ) {
    return [...events];
  }

  return events.map((event) =>
    event.id === eventId
      ? {
          ...target,
          pairingStatus: "disposed",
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

export const reassignLedgerEventSource = (
  event: LedgerEvent,
  source: Source,
  now: number,
): LedgerEvent => ({
  ...event,
  sourceId: source.id,
  sourceLabel: source.label,
  updatedAt: now,
});

export type SetLedgerEventTextInput = {
  note: string | null;
  counterparty: string | null;
};

const readText = (value: string | null): string | null => {
  const trimmed = value?.trim() ?? "";

  return trimmed === "" ? null : trimmed;
};

export const setLedgerEventText = (
  event: LedgerEvent,
  input: SetLedgerEventTextInput,
): LedgerMergeOutcome => {
  const note = readText(input.note);
  const counterparty = readText(input.counterparty);

  if (note === event.note && counterparty === event.counterparty) {
    return { event, changed: false };
  }

  return { event: { ...event, note, counterparty }, changed: true };
};
