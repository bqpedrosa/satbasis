import {
  claimedEventIds,
  classifyLedgerReceipt,
  declareLedgerDisposal,
  groupLedgerEvents,
  type LedgerEvent,
  pairLedgerEvents,
  type ReceiptClassification,
  reassignLedgerEventSource,
  redecideReceiptForGroup,
  type SetLedgerEventTextInput,
  setLedgerEventText,
  type TransferGroup,
  ungroupLedgerEvents,
  unpairLedgerEvent,
} from "@satbasis/core";
import { db } from "./client";
import { ledgerRepository } from "./ledger-repository";
import { sourceRepository } from "./source-repository";

const readEvents = (): Promise<readonly LedgerEvent[]> =>
  ledgerRepository.listEvents();

const selectByIds = (
  events: readonly LedgerEvent[],
  ids: readonly string[],
): LedgerEvent[] => events.filter((event) => ids.includes(event.id));

const isLinked = (
  events: readonly LedgerEvent[],
  id: string,
  counterpartId: string,
): boolean =>
  events.some(
    (event) =>
      event.id === id &&
      (event.type === "selfTransferOut" || event.type === "selfTransferIn") &&
      event.pairedEventId === counterpartId,
  );

export const pairStoredLedgerEvents = async (
  id: string,
  counterpartId: string,
): Promise<LedgerEvent[] | null> => {
  const [events, groups] = await Promise.all([
    readEvents(),
    ledgerRepository.listGroups(),
  ]);

  if (
    !events.some((event) => event.id === id) ||
    !events.some((event) => event.id === counterpartId)
  ) {
    return null;
  }

  const claimed = claimedEventIds(groups);

  if (claimed.has(id) || claimed.has(counterpartId)) {
    return null;
  }

  const updated = pairLedgerEvents(events, id, counterpartId, Date.now());

  if (!isLinked(updated, id, counterpartId)) {
    return null;
  }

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

export const declareDisposalStoredLedgerEvent = async (
  id: string,
): Promise<LedgerEvent[] | null> => {
  const events = await readEvents();

  if (!events.some((event) => event.id === id)) {
    return null;
  }

  const updated = declareLedgerDisposal(events, id, Date.now());
  await ledgerRepository.upsertEvents(updated);

  return selectByIds(updated, [id]);
};

type GroupRefusal = {
  outcome: "refused";
  excessSats: number;
  message: string;
};

export type GroupWritten = {
  outcome: "written";
  events: LedgerEvent[];
  group: TransferGroup;
};

export type GroupStoredOutcome = GroupWritten | GroupRefusal | null;

export const groupStoredLedgerEvents = async (
  outflowIds: readonly string[],
  inflowIds: readonly string[],
): Promise<GroupStoredOutcome> => {
  const [events, groups] = await Promise.all([
    readEvents(),
    ledgerRepository.listGroups(),
  ]);
  const now = Date.now();
  const byId = new Map(events.map((event) => [event.id, event]));
  const memberIds = [...outflowIds, ...inflowIds];

  if (!memberIds.every((id) => byId.has(id))) {
    return null;
  }

  const redecidedInflowIds: string[] = [];
  const replacements = new Map<string, LedgerEvent>();

  for (const id of inflowIds) {
    const event = byId.get(id);

    if (event?.type !== "unknownBasisAcquisition") {
      continue;
    }

    const redecided = redecideReceiptForGroup(event, now);

    if (redecided === null) {
      return null;
    }

    replacements.set(id, redecided);
    redecidedInflowIds.push(id);
  }

  const proposed = events.map((event) => replacements.get(event.id) ?? event);
  const result = groupLedgerEvents({
    events: proposed,
    groups,
    outflowIds,
    inflowIds,
    redecidedInflowIds,
    now,
  });

  if (result.outcome === "refused") {
    return {
      outcome: "refused",
      excessSats: result.excessSats,
      message: result.message,
    };
  }

  if (result.outcome === "invalid") {
    return null;
  }

  await db.transaction("rw", [db.events, db["transfer-groups"]], async () => {
    await ledgerRepository.upsertEvents(result.events);
    await ledgerRepository.upsertGroups([result.group]);
  });

  return {
    outcome: "written",
    events: selectByIds(result.events, memberIds),
    group: result.group,
  };
};

export const ungroupStoredLedgerEvents = async (
  groupId: string,
): Promise<LedgerEvent[] | null> => {
  const [events, groups] = await Promise.all([
    readEvents(),
    ledgerRepository.listGroups(),
  ]);
  const result = ungroupLedgerEvents({
    events,
    groups,
    groupId,
    now: Date.now(),
  });

  if (result === null) {
    return null;
  }

  const memberIds = [
    ...result.group.outflowEventIds,
    ...result.group.inflowEventIds,
  ];

  await db.transaction("rw", [db.events, db["transfer-groups"]], async () => {
    await ledgerRepository.upsertEvents(result.events);
    await ledgerRepository.deleteGroups([groupId]);
  });

  return selectByIds(result.events, memberIds);
};

export const classifyStoredLedgerEvent = async (
  id: string,
  classification: ReceiptClassification,
  basisMinor: number,
): Promise<LedgerEvent | null> => {
  const target = (await readEvents()).find((event) => event.id === id);

  if (target === undefined) {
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

export const deleteStoredLedgerEvent = async (
  id: string,
): Promise<LedgerEvent | null> => {
  const target = (await readEvents()).find((event) => event.id === id);

  if (target === undefined) {
    return null;
  }

  await ledgerRepository.deleteEvents([id], Date.now());

  return target;
};

export const restoreStoredLedgerEvent = async (
  event: LedgerEvent,
): Promise<LedgerEvent | null> => {
  if (event.sourceId !== null) {
    const sources = await sourceRepository.listSources();

    if (!sources.some((source) => source.id === event.sourceId)) {
      return null;
    }
  }

  await ledgerRepository.restoreEvent(event);

  return event;
};

export const reassignStoredLedgerEvent = async (
  id: string,
  sourceId: string,
): Promise<LedgerEvent | null> => {
  const [events, sources] = await Promise.all([
    readEvents(),
    sourceRepository.listSources(),
  ]);
  const target = events.find((event) => event.id === id);
  const source = sources.find((candidate) => candidate.id === sourceId);

  if (target === undefined || source === undefined) {
    return null;
  }

  if (target.sourceId === source.id && target.sourceLabel === source.label) {
    return target;
  }

  const updated = reassignLedgerEventSource(target, source, Date.now());
  await ledgerRepository.upsertEvents([updated]);

  return updated;
};

export const setStoredLedgerEventText = async (
  id: string,
  input: SetLedgerEventTextInput,
): Promise<LedgerEvent | null> => {
  const target = (await readEvents()).find((event) => event.id === id);

  if (target === undefined) {
    return null;
  }

  const { event: updated, changed } = setLedgerEventText(target, input);

  if (!changed) {
    return null;
  }

  await ledgerRepository.upsertEvents([updated]);

  return updated;
};
