import type { Source, SourceRepository } from "@zk-sats/core";
import { db, type StoredSource } from "./client";

const project = (stored: StoredSource): Source => ({
  id: stored.id,
  createdAt: stored.createdAt,
  updatedAt: stored.updatedAt,
  kind: stored.kind,
  label: stored.label,
  status: stored.status,
  lastSyncedAt: stored.lastSyncedAt,
  lastError: stored.lastError,
});

const byNewest = (left: Source, right: Source): number =>
  right.createdAt - left.createdAt || left.id.localeCompare(right.id);

export const listSources = async (): Promise<Source[]> => {
  const stored = await db.sources.toArray();

  return stored.map(project).sort(byNewest);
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

export const removeSource = async (id: string): Promise<void> => {
  await db.sources.delete(id);
};

export const clearSources = async (): Promise<void> => {
  await db.sources.clear();
};

export const sourceRepository: SourceRepository = {
  listSources,
  upsertSources,
  saveWalletSource,
  removeSource,
  clear: clearSources,
};
