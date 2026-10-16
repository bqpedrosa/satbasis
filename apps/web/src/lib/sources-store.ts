"use client";

import type { Source, SourceKind } from "@zk-sats/core";
import { forgetStrikeKey, sourceRepository } from "./db";

export type NewSource = {
  kind: SourceKind;
  label: string;
};

const makeId = (): string => {
  const random = globalThis.crypto?.randomUUID?.();

  return random === undefined
    ? `src_${Date.now()}_${Math.random().toString(36).slice(2)}`
    : `src_${random}`;
};

const buildSource = ({ kind, label }: NewSource): Source => {
  const now = Date.now();

  return {
    id: makeId(),
    kind,
    label,
    status: "active",
    lastSyncedAt: now,
    lastError: null,
    createdAt: now,
    updatedAt: now,
  };
};

export const listSources = async (): Promise<Source[]> => [
  ...(await sourceRepository.listSources()),
];

export const addSource = async (input: NewSource): Promise<Source> => {
  const source = buildSource(input);

  await sourceRepository.upsertSources([source]);

  return source;
};

export const addWalletSource = async ({
  label,
  descriptor,
}: {
  label: string;
  descriptor: string;
}): Promise<Source> => {
  const source = buildSource({ kind: "wallet", label });

  await sourceRepository.saveWalletSource({ source, descriptor });

  return source;
};

export const removeSource = async (id: string): Promise<void> => {
  await forgetStrikeKey(id);
  await sourceRepository.removeSource(id);
};

export const clearSources = async (): Promise<void> => {
  await sourceRepository.clear();
};
