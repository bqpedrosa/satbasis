import {
  classifyLedgerReceipt as classifyReceipt,
  type LedgerEvent,
  pairLedgerEvents as linkEvents,
  type ReceiptClassification,
  unpairLedgerEvent as unlinkEvent,
} from "@zk-sats/core";
import { LedgerEventNotFoundError } from "../../lib";
import { getDemoLedgerEvents, listDemoLedgerEvents } from "./ledger.provider";
import type { LedgerEventsQuery } from "./ledger.schema";

const findEvent = (
  events: LedgerEvent[],
  id: string,
): LedgerEvent | undefined => events.find((candidate) => candidate.id === id);

const assertEventExists = (events: LedgerEvent[], id: string): void => {
  if (findEvent(events, id) === undefined) {
    throw new LedgerEventNotFoundError(id);
  }
};

export const listLedgerEvents = (query: LedgerEventsQuery) =>
  listDemoLedgerEvents(query);

export const pairLedgerEvent = (
  id: string,
  counterpartId: string,
): LedgerEvent[] => {
  const events = getDemoLedgerEvents();
  assertEventExists(events, id);
  assertEventExists(events, counterpartId);

  return linkEvents(events, id, counterpartId, Date.now());
};

export const unpairLedgerEvent = (id: string): LedgerEvent[] => {
  const events = getDemoLedgerEvents();
  assertEventExists(events, id);

  return unlinkEvent(events, id, Date.now());
};

export const classifyLedgerEvent = (
  id: string,
  classification: ReceiptClassification,
  basisMinor: number,
): LedgerEvent => {
  const events = getDemoLedgerEvents();
  const event = findEvent(events, id);

  if (event === undefined) {
    throw new LedgerEventNotFoundError(id);
  }

  return classifyReceipt(event, classification, basisMinor, Date.now());
};
