import {
  type CursorPaginatedResponse,
  type DeletedEvent,
  decodeLedgerEventCursor,
  encodeLedgerEventCursor,
  type LedgerEvent,
  type LedgerEventCursor,
  type LedgerEventPageQuery,
  type LedgerEventPageResult,
  type LedgerEventQuery,
  type LedgerEventType,
  type LedgerOrder,
  type LedgerRepository,
  type TransferGroup,
} from "@zk-sats/core";
import {
  type Collection,
  db,
  OCCURRED_AT_ID_INDEX,
  TYPE_OCCURRED_AT_ID_INDEX,
} from "./client";

const DEFAULT_LIMIT = 20;
const MAX_LIMIT = 100;

type LedgerCollection = Collection<LedgerEvent, string>;

const clampLimit = (limit: number | undefined): number =>
  Math.min(Math.max(limit ?? DEFAULT_LIMIT, 1), MAX_LIMIT);

const encodeEventCursor = (event: LedgerEvent): string =>
  encodeLedgerEventCursor([event.occurredAt, event.id]);

const keysAfter = (
  type: LedgerEventType | undefined,
  position: LedgerEventCursor | null,
): LedgerCollection => {
  if (type === undefined) {
    return position === null
      ? db.events.orderBy(OCCURRED_AT_ID_INDEX)
      : db.events.where(OCCURRED_AT_ID_INDEX).above(position);
  }

  return position === null
    ? db.events.where(TYPE_OCCURRED_AT_ID_INDEX).between([type], [type, []])
    : db.events
        .where(TYPE_OCCURRED_AT_ID_INDEX)
        .between([type, ...position], [type, []], false, true);
};

const keysBefore = (
  type: LedgerEventType | undefined,
  position: LedgerEventCursor | null,
): LedgerCollection => {
  if (type === undefined) {
    return position === null
      ? db.events.orderBy(OCCURRED_AT_ID_INDEX)
      : db.events.where(OCCURRED_AT_ID_INDEX).below(position);
  }

  return position === null
    ? db.events.where(TYPE_OCCURRED_AT_ID_INDEX).between([type], [type, []])
    : db.events
        .where(TYPE_OCCURRED_AT_ID_INDEX)
        .between([type], [type, ...position], true, false);
};

const collect = async (
  type: LedgerEventType | undefined,
  position: LedgerEventCursor | null,
  order: LedgerOrder,
  direction: "forward" | "backward",
  limit: number,
): Promise<LedgerEvent[]> => {
  const forward = direction === "forward";
  const ascending = order === "asc";
  const useKeysAfter = forward === ascending;
  const source = useKeysAfter
    ? keysAfter(type, position)
    : keysBefore(type, position).reverse();

  return source.limit(limit + 1).toArray();
};

const orderedCollection = (
  type: LedgerEventType | undefined,
  order: LedgerOrder,
): LedgerCollection =>
  order === "asc" ? keysAfter(type, null) : keysBefore(type, null).reverse();
export const upsertEvents = async (
  events: readonly LedgerEvent[],
): Promise<void> => {
  await db.events.bulkPut([...events]);
};

export const listEvents = async (): Promise<readonly LedgerEvent[]> =>
  db.events.toArray();

const deleteEvents = async (
  ids: readonly string[],
  deletedAt: number,
): Promise<void> => {
  await db.transaction("rw", [db.events, db["deleted-events"]], async () => {
    const stored = await db.events
      .where("id")
      .anyOf([...ids])
      .toArray();
    const storedIds = stored.map((event) => event.id);
    const marks = await db["deleted-events"].bulkGet(storedIds);
    const tombstones = storedIds.flatMap((id, index) =>
      marks[index] === undefined ? [{ id, deletedAt }] : [],
    );

    await db["deleted-events"].bulkPut(tombstones);
    await db.events.bulkDelete(storedIds);
  });
};

const restoreEvent = async (event: LedgerEvent): Promise<void> => {
  await db.transaction("rw", [db.events, db["deleted-events"]], async () => {
    await db.events.put(event);
    await db["deleted-events"].delete(event.id);
  });
};

export const listDeletedEvents = async (): Promise<readonly DeletedEvent[]> =>
  db["deleted-events"].toArray();

export const countEvents = async (): Promise<number> => db.events.count();

const upsertGroups = async (
  groups: readonly TransferGroup[],
): Promise<void> => {
  await db["transfer-groups"].bulkPut([...groups]);
};

export const listGroups = async (): Promise<readonly TransferGroup[]> =>
  db["transfer-groups"].toArray();

const deleteGroups = async (ids: readonly string[]): Promise<void> => {
  await db["transfer-groups"].bulkDelete([...ids]);
};

export const clear = async (): Promise<void> => {
  await db.transaction(
    "rw",
    [db.events, db["transfer-groups"], db["deleted-events"]],
    async () => {
      await db.events.clear();
      await db["transfer-groups"].clear();
      await db["deleted-events"].clear();
    },
  );
};

export const queryEvents = async ({
  cursor = null,
  limit,
  direction = "forward",
  order = "desc",
  type,
}: LedgerEventQuery = {}): Promise<CursorPaginatedResponse<LedgerEvent>> => {
  const pageSize = clampLimit(limit);
  const position = cursor === null ? null : decodeLedgerEventCursor(cursor);
  const rows = await collect(type, position, order, direction, pageSize);
  const hasMore = rows.length > pageSize;
  const page = rows.slice(0, pageSize);
  const data = direction === "backward" ? [...page].reverse() : page;

  if (direction === "backward") {
    return {
      data,
      pagination: {
        nextCursor:
          cursor === null || data.length === 0
            ? null
            : encodeEventCursor(data[data.length - 1]),
        prevCursor: hasMore ? encodeEventCursor(data[0]) : null,
        hasNextPage: cursor !== null && data.length > 0,
      },
    };
  }

  return {
    data,
    pagination: {
      nextCursor: hasMore ? encodeEventCursor(data[data.length - 1]) : null,
      prevCursor:
        cursor === null || data.length === 0
          ? null
          : encodeEventCursor(data[0]),
      hasNextPage: hasMore,
    },
  };
};

export const queryEventPage = async ({
  from,
  order = "desc",
  page,
  pageSize,
  sourceId,
  to,
  type,
}: LedgerEventPageQuery = {}): Promise<LedgerEventPageResult> => {
  const resolvedPageSize = clampLimit(pageSize);
  const resolvedPage = Math.max(page ?? 1, 1);
  const offset = (resolvedPage - 1) * resolvedPageSize;
  const filteredCollection = (): LedgerCollection => {
    const collection = orderedCollection(type, order);

    return sourceId === undefined && from === undefined && to === undefined
      ? collection
      : collection.filter(
          (event) =>
            (sourceId === undefined || event.sourceId === sourceId) &&
            (from === undefined || event.occurredAt >= from) &&
            (to === undefined || event.occurredAt < to),
        );
  };
  const [data, total] = await Promise.all([
    filteredCollection().offset(offset).limit(resolvedPageSize).toArray(),
    filteredCollection().count(),
  ]);

  return { data, total };
};

export const ledgerRepository: LedgerRepository = {
  upsertEvents,
  listEvents,
  deleteEvents,
  restoreEvent,
  listDeletedEvents,
  queryEvents,
  queryEventPage,
  upsertGroups,
  listGroups,
  deleteGroups,
  clear,
};
