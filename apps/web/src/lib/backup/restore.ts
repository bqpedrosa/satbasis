import type { TransferGroup } from "@satbasis/core";
import { ZodError } from "zod";
import {
  notifyLocalDataRestored,
  type Preferences,
  setPreferences,
} from "@/lib";
import { type ReplaceStoresInput, replaceStores } from "@/lib/db";
import type { BackupDeps } from "./assembly";
import {
  type BackupBytes,
  decryptBackup,
  InsecureContextError,
  readBackupHeader,
  readBackupVersion,
  SUPPORTED_BACKUP_VERSIONS,
} from "./codec";
import { downloadBackup } from "./download";
import { createBackup } from "./export";
import type { BackupPayload } from "./payload";

export type RestoreFailure =
  | "unsupported-version"
  | "corrupt"
  | "unreadable"
  | "insecure-context"
  | "failed";

export class RestoreError extends Error {
  readonly reason: RestoreFailure;

  constructor(reason: RestoreFailure) {
    super(`backup restore failed: ${reason}`);
    this.name = "RestoreError";
    this.reason = reason;
  }
}

export type RestoreDeps = {
  backupDeps: Partial<BackupDeps>;
  download: (fileName: string, bytes: BackupBytes) => void;
  now: () => number;
  replaceStores: (input: ReplaceStoresInput) => Promise<void>;
  setPreferences: (preferences: Partial<Preferences>) => void;
};

const resolveDeps = (overrides: Partial<RestoreDeps>): RestoreDeps => ({
  backupDeps: {},
  download: downloadBackup,
  now: Date.now,
  replaceStores,
  setPreferences,
  ...overrides,
});

const readVersion = (bytes: Uint8Array): number => {
  try {
    return readBackupVersion(bytes);
  } catch {
    throw new RestoreError("corrupt");
  }
};

const readHeader = (bytes: Uint8Array) => {
  try {
    return readBackupHeader(bytes);
  } catch {
    throw new RestoreError("corrupt");
  }
};

const readPayload = async (
  bytes: Uint8Array,
  passphrase: string,
): Promise<BackupPayload> => {
  try {
    return await decryptBackup(bytes, passphrase);
  } catch (error) {
    if (error instanceof InsecureContextError) {
      throw new RestoreError("insecure-context");
    }

    throw new RestoreError(
      error instanceof ZodError ? "corrupt" : "unreadable",
    );
  }
};

const exportCurrentData = async (
  deps: RestoreDeps,
  passphrase: string,
): Promise<{ fileName: string; bytes: BackupBytes }> => {
  try {
    return await createBackup(passphrase, {
      deps: deps.backupDeps,
      now: deps.now(),
    });
  } catch {
    throw new RestoreError("failed");
  }
};

const restorableGroups = (payload: BackupPayload): TransferGroup[] => {
  const eventIds = new Set(payload.events.map((event) => event.id));

  return payload.groups.filter((group) =>
    [...group.outflowEventIds, ...group.inflowEventIds].every((id) =>
      eventIds.has(id),
    ),
  );
};

const swapStores = async (
  deps: RestoreDeps,
  payload: BackupPayload,
): Promise<void> => {
  try {
    await deps.replaceStores({
      events: payload.events,
      deposits: payload.deposits,
      sources: payload.sources,
      strikeKeys: payload.strikeKeys,
      groups: restorableGroups(payload),
      deletedEvents: payload.deletedEvents,
      statements: payload.statements,
    });
  } catch {
    throw new RestoreError("failed");
  }
};

const applyPreferences = (
  deps: RestoreDeps,
  payload: BackupPayload,
  exportedAt: number,
): void => {
  try {
    deps.setPreferences({
      currency: payload.preferences.currency,
      lastBackupAt: exportedAt,
    });
  } catch {
    return;
  }
};

export const restoreBackup = async (
  bytes: Uint8Array,
  passphrase: string,
  overrides: Partial<RestoreDeps> = {},
): Promise<void> => {
  const deps = resolveDeps(overrides);
  const version = readVersion(bytes);

  if (!SUPPORTED_BACKUP_VERSIONS.some((supported) => supported === version)) {
    throw new RestoreError("unsupported-version");
  }

  const header = readHeader(bytes);
  const payload = await readPayload(bytes, passphrase);
  const safetyCopy = await exportCurrentData(deps, passphrase);

  try {
    deps.download(safetyCopy.fileName, safetyCopy.bytes);
  } catch {
    throw new RestoreError("failed");
  }

  await swapStores(deps, payload);
  notifyLocalDataRestored();
  applyPreferences(deps, payload, header.exportedAt);
};
