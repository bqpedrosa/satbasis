import "client-only";
import type { StrikeKeyRepository } from "@satbasis/core";
import { db } from "./client";

export const saveStrikeKey = async (
  sourceId: string,
  key: string,
): Promise<void> => {
  await db["strike-keys"].put({ sourceId, key });
};

export const readStrikeKey = async (
  sourceId: string,
): Promise<string | null> => {
  const stored = await db["strike-keys"].get(sourceId);

  return stored?.key ?? null;
};

export const listStrikeKeySourceIds = async (): Promise<string[]> =>
  db["strike-keys"].toCollection().primaryKeys();

export const forgetStrikeKey = async (sourceId: string): Promise<void> => {
  await db["strike-keys"].delete(sourceId);
};

export const clearStrikeKeys = async (): Promise<void> => {
  await db["strike-keys"].clear();
};

export const strikeKeyRepository: StrikeKeyRepository = {
  saveStrikeKey,
  readStrikeKey,
  listStrikeKeySourceIds,
  forgetStrikeKey,
  clear: clearStrikeKeys,
};
