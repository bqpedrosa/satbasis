import {
  type ScanFailureCode,
  type Source,
  type SourceRepository,
  type SourceStatus,
  sourceSchema,
  type WalletDescriptorRecord,
} from "@satbasis/core";
import { db, type StoredSource } from "./client";
import { toSourceKind } from "./source-kind";

const project = (stored: StoredSource): Source =>
  sourceSchema.parse({
    id: stored.id,
    createdAt: stored.createdAt,
    updatedAt: stored.updatedAt,
    kind: toSourceKind(stored.kind),
    label: stored.label,
    status: stored.status,
    lastSyncedAt: stored.lastSyncedAt,
    lastError: stored.lastError,
  });

const byNewest = (left: Source, right: Source): number =>
  right.createdAt - left.createdAt || left.id.localeCompare(right.id);

export type WalletScanOutcome = {
  status: Extract<SourceStatus, "active" | "error" | "syncing">;
  lastError: ScanFailureCode | null;
  at: number;
};

export const listSources = async (): Promise<Source[]> => {
  const stored = await db.sources.toArray();

  return stored.map(project).sort(byNewest);
};

export const readWalletDescriptor = async (
  sourceId: string,
): Promise<string | null> => {
  const stored = await db.sources.get(sourceId);

  return typeof stored?.descriptor === "string" ? stored.descriptor : null;
};

export const listWalletDescriptors = async (): Promise<
  WalletDescriptorRecord[]
> => {
  const stored = await db.sources.toArray();

  return stored.flatMap((source) =>
    source.kind === "wallet" && typeof source.descriptor === "string"
      ? [
          {
            sourceId: source.id,
            descriptor: source.descriptor,
            createdAt: source.createdAt,
          },
        ]
      : [],
  );
};

export const upsertSources = async (
  sources: readonly Source[],
): Promise<void> => {
  await db.sources.bulkPut([...sources]);
};

export const saveWalletSource = async ({
  source,
  descriptor,
}: {
  source: Source;
  descriptor: string;
}): Promise<void> => {
  await db.sources.put({ ...source, descriptor });
};

export const recordDelivery = async (
  sourceId: string,
  at: number,
): Promise<void> => {
  const stored = await db.sources.get(sourceId);

  if (stored === undefined) {
    return;
  }

  const lastSyncedAt =
    stored.lastSyncedAt === null ? at : Math.max(stored.lastSyncedAt, at);
  const updatedAt = Math.max(stored.updatedAt, at);

  await db.sources.update(sourceId, { lastSyncedAt, updatedAt });
};

export const recordWalletScanOutcome = async (
  sourceId: string,
  { status, lastError, at }: WalletScanOutcome,
): Promise<Source | null> => {
  const stored = await db.sources.get(sourceId);

  if (stored === undefined) {
    return null;
  }

  const lastSyncedAt =
    status === "active"
      ? stored.lastSyncedAt === null
        ? at
        : Math.max(stored.lastSyncedAt, at)
      : stored.lastSyncedAt;
  const updatedAt = Math.max(stored.updatedAt, at);
  const updated: StoredSource = {
    ...stored,
    status,
    lastError,
    lastSyncedAt,
    updatedAt,
  };

  await db.sources.update(sourceId, {
    status,
    lastError,
    lastSyncedAt,
    updatedAt,
  });

  return project(updated);
};

export const removeSource = async (id: string): Promise<void> => {
  await db.sources.delete(id);
};

export const clearSources = async (): Promise<void> => {
  await db.sources.clear();
};

export const sourceRepository: SourceRepository = {
  listSources,
  listWalletDescriptors,
  upsertSources,
  saveWalletSource,
  recordDelivery,
  removeSource,
  clear: clearSources,
};
