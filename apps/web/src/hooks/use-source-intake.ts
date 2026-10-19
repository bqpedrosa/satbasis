import { useQueryClient } from "@tanstack/react-query";
import type {
  AccountType,
  CsvImportReport,
  DescriptorValidation,
  Source,
  WalletScan,
} from "@zk-sats/core";
import {
  noteStorageWrite,
  QUERY_KEYS,
  type StrikeKeyValidation,
  scanWalletDescriptor,
  validateStrikeKey,
  validateWalletDescriptor,
} from "@/lib";
import {
  importStrikeCsv,
  readCsvFile,
  recordDelivery,
  saveStrikeKey,
} from "@/lib/db";
import {
  addWalletSource,
  DuplicateSourceLabelError,
} from "@/lib/sources-store";
import { useAddSource } from "./use-add-source";

type DuplicateLabelRefusal = {
  ok: false;
  reason: "duplicateLabel";
  label: string;
};

type StorageRefusal = { ok: false; reason: "storage" };

const storageRefusal = (): StorageRefusal => ({ ok: false, reason: "storage" });

export type StrikeKeySubmission =
  | { ok: true; source: Source }
  | { ok: false; reason: "validation"; validation: StrikeKeyValidation }
  | DuplicateLabelRefusal
  | StorageRefusal;

export type StrikeCsvSubmission =
  | { ok: true; source: Source; reports: CsvImportReport[] }
  | DuplicateLabelRefusal
  | StorageRefusal;

export type WalletDescriptorSubmission =
  | { ok: true; source: Source; scan: WalletScan }
  | { ok: false; reason: "validation"; validation: DescriptorValidation }
  | DuplicateLabelRefusal
  | StorageRefusal;

type CreationOutcome =
  | { ok: true; source: Source }
  | DuplicateLabelRefusal
  | StorageRefusal;

const isDuplicateLabel = (error: unknown): error is DuplicateSourceLabelError =>
  error instanceof DuplicateSourceLabelError;

const createOrRefuse = async (
  create: () => Promise<Source>,
): Promise<CreationOutcome> => {
  try {
    return { ok: true, source: await create() };
  } catch (error) {
    if (isDuplicateLabel(error)) {
      return { ok: false, reason: "duplicateLabel", label: error.label };
    }

    return storageRefusal();
  }
};

export const useSourceIntake = () => {
  const addSource = useAddSource();
  const queryClient = useQueryClient();

  const createAccount = async (label: string): Promise<Source> =>
    addSource.mutateAsync({ kind: "strike", label });

  const resolveSource = async (
    account: Source | null,
    label: string,
  ): Promise<CreationOutcome> =>
    account === null
      ? await createOrRefuse(() => createAccount(label))
      : { ok: true, source: account };

  const submitStrikeKey = async ({
    apiKey,
    account,
    label,
    optIn,
  }: {
    apiKey: string;
    account: Source | null;
    label: string;
    optIn: boolean;
  }): Promise<StrikeKeySubmission> => {
    const validation = await validateStrikeKey(apiKey);

    if (!validation.valid) {
      return { ok: false, reason: "validation", validation };
    }

    const resolution = await resolveSource(account, label);

    if (!resolution.ok) {
      return resolution;
    }

    const source = resolution.source;

    if (optIn) {
      try {
        await saveStrikeKey(source.id, apiKey);
      } catch {
        return storageRefusal();
      }

      await queryClient.invalidateQueries({
        queryKey: QUERY_KEYS.strikeKeys.all,
      });
      void noteStorageWrite();
    }

    return { ok: true, source };
  };

  const submitStrikeCsv = async ({
    files,
    account,
    label,
  }: {
    files: readonly File[];
    account: Source | null;
    label: string;
  }): Promise<StrikeCsvSubmission> => {
    const resolution = await resolveSource(account, label);

    if (!resolution.ok) {
      return resolution;
    }

    const source = resolution.source;

    const now = Date.now();
    const importFiles = await Promise.all(files.map(readCsvFile));
    let reports: CsvImportReport[];

    try {
      reports = await importStrikeCsv(importFiles, {
        sourceId: source.id,
        sourceLabel: source.label,
        now,
      });

      await recordDelivery(source.id, now);
    } catch {
      return storageRefusal();
    }

    void noteStorageWrite();

    await queryClient.invalidateQueries({
      queryKey: QUERY_KEYS.ledger.all,
    });
    await queryClient.invalidateQueries({
      queryKey: QUERY_KEYS.sources.all,
    });

    return { ok: true, source, reports };
  };

  const submitWalletDescriptor = async ({
    descriptor,
    label,
    accountType,
    confirmedPrefix,
    onProgress,
  }: {
    descriptor: string;
    label: string;
    accountType: AccountType;
    confirmedPrefix: boolean;
    onProgress: (scan: WalletScan) => void;
  }): Promise<WalletDescriptorSubmission> => {
    const validation = validateWalletDescriptor(descriptor, {
      accountType,
      confirmedPrefix,
    });

    if (!validation.valid) {
      return { ok: false, reason: "validation", validation };
    }

    const scan = await scanWalletDescriptor(onProgress);
    const syncedAt = Date.now();
    const creation = await createOrRefuse(() =>
      addWalletSource({ descriptor, label, syncedAt }),
    );

    if (!creation.ok) {
      return creation;
    }

    const source = creation.source;

    void noteStorageWrite();

    await queryClient.invalidateQueries({
      queryKey: QUERY_KEYS.sources.all,
    });

    return { ok: true, source, scan };
  };

  return { submitStrikeKey, submitStrikeCsv, submitWalletDescriptor };
};
