"use client";

import type { Source, SourceKind } from "@zk-sats/core";
import { forgetStrikeKey, sourceRepository } from "./db";

export type NewSource = {
  kind: SourceKind;
  label: string;
};

export class DuplicateSourceLabelError extends Error {
  readonly label: string;

  constructor(label: string) {
    super(`a source labelled "${label}" already exists`);
    this.name = "DuplicateSourceLabelError";
    this.label = label;
  }
}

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
    lastSyncedAt: null,
    lastError: null,
    createdAt: now,
    updatedAt: now,
  };
};

export const listSources = async (): Promise<Source[]> => [
  ...(await sourceRepository.listSources()),
];

const normaliseLabel = (label: string): string => label.trim().toLowerCase();

const assertLabelAvailable = async (label: string): Promise<void> => {
  const wanted = normaliseLabel(label);
  const existing = (await listSources()).find(
    (source) => normaliseLabel(source.label) === wanted,
  );

  if (existing !== undefined) {
    throw new DuplicateSourceLabelError(existing.label);
  }
};

export const addSource = async (input: NewSource): Promise<Source> => {
  const label = input.label.trim();

  await assertLabelAvailable(label);

  const source = buildSource({ ...input, label });

  await sourceRepository.upsertSources([source]);

  return source;
};

export const addWalletSource = async ({
  label,
  descriptor,
  syncedAt,
}: {
  label: string;
  descriptor: string;
  syncedAt: number;
}): Promise<Source> => {
  const trimmed = label.trim();

  await assertLabelAvailable(trimmed);

  const source = buildSource({ kind: "wallet", label: trimmed });
  const delivered = { ...source, lastSyncedAt: syncedAt };

  await sourceRepository.saveWalletSource({
    source: delivered,
    descriptor,
  });

  return delivered;
};

export const removeSource = async (id: string): Promise<void> => {
  await forgetStrikeKey(id);
  await sourceRepository.removeSource(id);
};

export const clearSources = async (): Promise<void> => {
  await sourceRepository.clear();
};
