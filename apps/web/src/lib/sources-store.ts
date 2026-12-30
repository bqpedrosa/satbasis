"use client";

import {
  descriptorKeyMaterial,
  type ScriptType,
  type Source,
  type SourceKind,
} from "@satbasis/core";
import {
  chainStateRepository,
  reconciliationRepository,
  sourceRepository,
  statementRepository,
  strikeKeyRepository,
} from "./db";
import {
  forgetAllSessionStrikeKeys,
  forgetSessionStrikeKey,
} from "./strike-session-key";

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

export class DuplicateSourceDescriptorError extends Error {
  readonly label: string;

  constructor(label: string) {
    super(`a wallet source for this account already exists as "${label}"`);
    this.name = "DuplicateSourceDescriptorError";
    this.label = label;
  }
}

export type SourceRemovalStep =
  | "strikeKey"
  | "sessionStrikeKey"
  | "statements"
  | "reconciliation"
  | "chainState";

export class SourceRemovalError extends Error {
  readonly removed: readonly SourceRemovalStep[];

  constructor(removed: readonly SourceRemovalStep[], cause?: unknown) {
    super("Source could not be removed", { cause });
    this.name = "SourceRemovalError";
    this.removed = removed;
  }
}

export const isSourceRemovalError = (
  error: unknown,
): error is SourceRemovalError => error instanceof SourceRemovalError;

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

const assertDescriptorAvailable = async (descriptor: string): Promise<void> => {
  const material = descriptorKeyMaterial(descriptor);

  if (material === null) {
    return;
  }

  const owners = new Set(
    (await sourceRepository.listWalletDescriptors())
      .filter((row) => descriptorKeyMaterial(row.descriptor) === material)
      .map((row) => row.sourceId),
  );
  const existing = (await listSources()).find((source) =>
    owners.has(source.id),
  );

  if (existing !== undefined) {
    throw new DuplicateSourceDescriptorError(existing.label);
  }
};

export const addSource = async (input: NewSource): Promise<Source> => {
  const label = input.label.trim();

  await assertLabelAvailable(label);

  const source = buildSource({ ...input, label });

  await sourceRepository.upsertSources([source]);

  return source;
};

export const beginWalletSource = async ({
  label,
  descriptor,
  scriptType,
}: {
  label: string;
  descriptor: string;
  scriptType: ScriptType;
}): Promise<Source> => {
  const trimmed = label.trim();

  await assertLabelAvailable(trimmed);
  await assertDescriptorAvailable(descriptor);

  const source: Source = {
    ...buildSource({ kind: "wallet", label: trimmed }),
    status: "syncing",
  };

  await sourceRepository.saveWalletSource({ source, descriptor, scriptType });

  return source;
};

export const removeSource = async (id: string): Promise<void> => {
  const removed: SourceRemovalStep[] = [];

  try {
    await strikeKeyRepository.forgetStrikeKey(id);
    removed.push("strikeKey");
    forgetSessionStrikeKey(id);
    removed.push("sessionStrikeKey");
    await statementRepository.forgetStatementsForSource(id);
    removed.push("statements");
    await reconciliationRepository.forgetReconciliation(id);
    removed.push("reconciliation");
    const chainStateRemoved = await chainStateRepository
      .removeWalletChainState(id)
      .then(() => true)
      .catch(() => false);

    if (chainStateRemoved) {
      removed.push("chainState");
    }

    await sourceRepository.removeSource(id);
  } catch (error) {
    throw new SourceRemovalError(removed, error);
  }
};

export const clearSources = async (): Promise<void> => {
  forgetAllSessionStrikeKeys();
  await sourceRepository.clear();
};
