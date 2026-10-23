import { useQueryClient } from "@tanstack/react-query";
import type {
  AccountType,
  CsvImportReport,
  DescriptorValidation,
  ScanFailureCode,
  Source,
  WalletScan,
} from "@zk-sats/core";
import {
  noteStorageWrite,
  QUERY_KEYS,
  type StrikeKeyValidation,
  validateStrikeKey,
  validateWalletDescriptor,
} from "@/lib";
import {
  chainStateRepository,
  importStrikeCsv,
  readCsvFile,
  recordDelivery,
  saveStrikeKey,
  sourceRepository,
} from "@/lib/db";
import {
  beginWalletSource,
  DuplicateSourceLabelError,
} from "@/lib/sources-store";
import {
  listWalletSources,
  runWalletReceiptsBatch,
  type WalletReceiptFailure,
} from "@/lib/wallet-receipts-batch";
import { runWalletScan } from "@/lib/wallet-scan-run";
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
  | {
      ok: true;
      source: Source;
      reports: CsvImportReport[];
      receiptFailures: WalletReceiptFailure[];
    }
  | DuplicateLabelRefusal
  | StorageRefusal;

export type WalletDescriptorSubmission =
  | { ok: true; source: Source; scan: WalletScan }
  | { ok: false; reason: "validation"; validation: DescriptorValidation }
  | DuplicateLabelRefusal
  | StorageRefusal
  | { ok: false; reason: "ledger"; source: Source; scan: WalletScan }
  | {
      ok: false;
      reason: "scanFailed";
      code: ScanFailureCode;
      scan: WalletScan;
    };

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

const discardWalletIntake = async (sourceId: string): Promise<void> => {
  await chainStateRepository
    .removeWalletChainState(sourceId)
    .catch(() => undefined);
  await sourceRepository.removeSource(sourceId).catch(() => undefined);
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
    let wallets: Awaited<ReturnType<typeof listWalletSources>>;

    try {
      wallets = await listWalletSources();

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

    const receiptFailures = await runWalletReceiptsBatch({ wallets, now });

    await queryClient.invalidateQueries({
      queryKey: QUERY_KEYS.ledger.all,
    });
    await queryClient.invalidateQueries({
      queryKey: QUERY_KEYS.sources.all,
    });

    return { ok: true, source, reports, receiptFailures };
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

    const creation = await createOrRefuse(() =>
      beginWalletSource({ label, descriptor }),
    );

    if (!creation.ok) {
      return creation;
    }

    const pending = creation.source;
    const run = await runWalletScan({
      walletId: pending.id,
      deeper: false,
      onProgress,
    });

    if (!run.ok && run.reason === "unavailable") {
      await discardWalletIntake(pending.id);
      return storageRefusal();
    }

    void noteStorageWrite();

    if (run.ok) {
      await queryClient.invalidateQueries({
        queryKey: QUERY_KEYS.ledger.all,
      });
      await queryClient.invalidateQueries({
        queryKey: QUERY_KEYS.sources.all,
      });

      return { ok: true, source: run.source, scan: run.scan };
    }

    await queryClient.invalidateQueries({
      queryKey: QUERY_KEYS.sources.all,
    });

    return run.reason === "receipts"
      ? { ok: false, reason: "ledger", source: run.source, scan: run.scan }
      : {
          ok: false,
          reason: "scanFailed",
          code: run.code,
          scan: run.scan,
        };
  };

  return { submitStrikeKey, submitStrikeCsv, submitWalletDescriptor };
};
