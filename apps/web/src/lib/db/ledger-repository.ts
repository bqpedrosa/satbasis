import type {
  DeletedEvent,
  LedgerEvent,
  LedgerEventPageQuery,
  LedgerEventPageResult,
  LedgerEventType,
  LedgerOrder,
  LedgerRepository,
  TransferGroup,
} from "@satbasis/core";
import {
  type Collection,
  db,
  OCCURRED_AT_ID_INDEX,
  SOURCE_OCCURRED_AT_ID_INDEX,
  TYPE_OCCURRED_AT_ID_INDEX,
} from "./client";

const DEFAULT_LIMIT = 20;
const MAX_LIMIT = 100;

type LedgerCollection = Collection<LedgerEvent, string>;

const clampLimit = (limit: number | undefined): number =>
  Math.min(Math.max(limit ?? DEFAULT_LIMIT, 1), MAX_LIMIT);

const collectionForSourceOrType = (
  sourceId: string | undefined,
  type: LedgerEventType | undefined,
): LedgerCollection => {
  if (sourceId !== undefined) {
    return db.events
      .where(SOURCE_OCCURRED_AT_ID_INDEX)
      .between([sourceId], [sourceId, []]);
  }

  return type === undefined
    ? db.events.orderBy(OCCURRED_AT_ID_INDEX)
    : db.events.where(TYPE_OCCURRED_AT_ID_INDEX).between([type], [type, []]);
};

const orderedCollection = (
  sourceId: string | undefined,
  type: LedgerEventType | undefined,
  order: LedgerOrder,
): LedgerCollection =>
  order === "asc"
    ? collectionForSourceOrType(sourceId, type)
    : collectionForSourceOrType(sourceId, type).reverse();
export const upsertEvents = async (
  events: readonly LedgerEvent[],
): Promise<void> => {
  await db.events.bulkPut([...events]);
};

export const listEvents = async (): Promise<readonly LedgerEvent[]> =>
  db.events.toArray();

export const getEvent = async (id: string): Promise<LedgerEvent | undefined> =>
  db.events.get(id);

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
    const tombstones = stored.flatMap((event, index) =>
      marks[index] === undefined
        ? [
            {
              id: event.id,
              deletedAt,
              occurredAt: event.occurredAt,
              type: event.type,
              sats: event.sats,
              sourceLabel: event.sourceLabel,
              description: event.description,
            },
          ]
        : [],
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

const hasNoRecordedBasis = (event: LedgerEvent): boolean =>
  (event.type === "unknownBasisAcquisition" && event.amountMinor === null) ||
  (event.type === "selfTransferIn" &&
    (event.pairingStatus === "pending" || event.pairingStatus === "unpaired"));

export const queryEventPage = async ({
  basis,
  from,
  ids,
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
  const idSet = ids === undefined ? undefined : new Set(ids);
  const filteredCollection = (): LedgerCollection => {
    const collection = orderedCollection(sourceId, type, order);
    const needsFilter =
      from !== undefined ||
      to !== undefined ||
      basis !== undefined ||
      ids !== undefined ||
      (sourceId !== undefined && type !== undefined);

    return needsFilter
      ? collection.filter(
          (event) =>
            (type === undefined || event.type === type) &&
            (from === undefined || event.occurredAt >= from) &&
            (to === undefined || event.occurredAt < to) &&
            (basis === undefined || hasNoRecordedBasis(event)) &&
            (idSet === undefined || idSet.has(event.id)),
        )
      : collection;
  };
  const [data, total] = await Promise.all([
    filteredCollection().offset(offset).limit(resolvedPageSize).toArray(),
    filteredCollection().count(),
  ]);

  return { data, total };
};

export const ledgerRepository: LedgerRepository = {
  upsertEvents,
  getEvent,
  listEvents,
  deleteEvents,
  restoreEvent,
  listDeletedEvents,
  queryEventPage,
  upsertGroups,
  listGroups,
  deleteGroups,
  clear,
};
