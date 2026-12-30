import type {
  AccountType,
  CsvImportReport,
  DescriptorValidation,
  ScanFailureCode,
  Source,
  SourceKind,
  WalletScan,
} from "@satbasis/core";
import { useQueryClient } from "@tanstack/react-query";
import {
  noteStorageWrite,
  QUERY_KEYS,
  rememberStrikeKey,
  type StrikeKeyValidation,
  validateStrikeKey,
  validateWalletDescriptor,
} from "@/lib";
import {
  chainStateRepository,
  importCoinbaseCsv,
  importStrikeCsv,
  readCsvFile,
  recordDelivery,
  saveStrikeKey,
} from "@/lib/db";
import {
  beginWalletSource,
  DuplicateSourceDescriptorError,
  DuplicateSourceLabelError,
  removeSource,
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

type DescriptorDuplicateRefusal = {
  ok: false;
  reason: "duplicateDescriptor";
  label: string;
};

type StorageRefusal = { ok: false; reason: "storage" };

type StrikeKeyNotStoredRefusal = {
  ok: false;
  reason: "keyNotStored";
  source: Source;
};

type CsvStatementKind = Extract<SourceKind, "strike" | "coinbase">;

const storageRefusal = (): StorageRefusal => ({ ok: false, reason: "storage" });

export type StrikeKeySubmission =
  | { ok: true; source: Source }
  | { ok: false; reason: "validation"; validation: StrikeKeyValidation }
  | DuplicateLabelRefusal
  | DescriptorDuplicateRefusal
  | StorageRefusal
  | StrikeKeyNotStoredRefusal;

export type CsvStatementSubmission =
  | {
      ok: true;
      source: Source;
      reports: CsvImportReport[];
      receiptFailures: WalletReceiptFailure[];
    }
  | {
      ok: false;
      reason: "partial";
      source: Source;
      reports: CsvImportReport[];
      notImported: string[];
    }
  | DuplicateLabelRefusal
  | DescriptorDuplicateRefusal
  | StorageRefusal;

export type WalletDescriptorSubmission =
  | { ok: true; source: Source; scan: WalletScan }
  | { ok: false; reason: "validation"; validation: DescriptorValidation }
  | DuplicateLabelRefusal
  | DescriptorDuplicateRefusal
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
  | DescriptorDuplicateRefusal
  | StorageRefusal;

const isDuplicateLabel = (error: unknown): error is DuplicateSourceLabelError =>
  error instanceof DuplicateSourceLabelError;

const isDuplicateDescriptor = (
  error: unknown,
): error is DuplicateSourceDescriptorError =>
  error instanceof DuplicateSourceDescriptorError;

const createOrRefuse = async (
  create: () => Promise<Source>,
): Promise<CreationOutcome> => {
  try {
    return { ok: true, source: await create() };
  } catch (error) {
    if (isDuplicateLabel(error)) {
      return { ok: false, reason: "duplicateLabel", label: error.label };
    }

    if (isDuplicateDescriptor(error)) {
      return { ok: false, reason: "duplicateDescriptor", label: error.label };
    }

    return storageRefusal();
  }
};

const discardSourceRow = async (sourceId: string): Promise<boolean> => {
  try {
    await removeSource(sourceId);
    return true;
  } catch {
    return false;
  }
};

const discardWalletIntake = async (sourceId: string): Promise<void> => {
  await chainStateRepository
    .removeWalletChainState(sourceId)
    .catch(() => undefined);
  await discardSourceRow(sourceId);
};

export const useSourceIntake = () => {
  const addSource = useAddSource();
  const queryClient = useQueryClient();

  const createAccount = async (
    kind: SourceKind,
    label: string,
  ): Promise<Source> => addSource.mutateAsync({ kind, label });

  const resolveSource = async (
    account: Source | null,
    label: string,
    kind: SourceKind,
  ): Promise<CreationOutcome> =>
    account === null
      ? await createOrRefuse(() => createAccount(kind, label))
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

    const resolution = await resolveSource(account, label, "strike");

    if (!resolution.ok) {
      return resolution;
    }

    const source = resolution.source;
    const createdRow = account === null;

    if (optIn) {
      try {
        await saveStrikeKey(source.id, apiKey);
      } catch {
        const discarded = createdRow
          ? await discardSourceRow(source.id)
          : false;

        await queryClient.invalidateQueries({
          queryKey: QUERY_KEYS.sources.all,
        });

        if (createdRow && discarded) {
          return storageRefusal();
        }

        rememberStrikeKey(source.id, apiKey);

        return { ok: false, reason: "keyNotStored", source };
      }

      await queryClient.invalidateQueries({
        queryKey: QUERY_KEYS.strikeKeys.all,
      });
      void noteStorageWrite();
    }

    rememberStrikeKey(source.id, apiKey);

    return { ok: true, source };
  };

  const submitStatementCsv = async ({
    kind,
    files,
    account,
    label,
  }: {
    kind: CsvStatementKind;
    files: readonly File[];
    account: Source | null;
    label: string;
  }): Promise<CsvStatementSubmission> => {
    const resolution = await resolveSource(account, label, kind);

    if (!resolution.ok) {
      return resolution;
    }

    const source = resolution.source;
    const createdRow = account === null;
    const now = Date.now();
    let wallets: Awaited<ReturnType<typeof listWalletSources>> = [];
    const reports: CsvImportReport[] = [];
    let landed = 0;
    let failed = false;

    try {
      wallets = await listWalletSources();

      const importFiles = await Promise.all(files.map(readCsvFile));
      const importCsv = kind === "strike" ? importStrikeCsv : importCoinbaseCsv;

      for (const file of importFiles) {
        const [report] = await importCsv([file], {
          sourceId: source.id,
          sourceLabel: source.label,
          now,
        });

        if (report !== undefined) {
          reports.push(report);
        }

        landed += 1;
      }
    } catch {
      failed = true;
    }

    const stored = reports.some(
      (report) => report.imported > 0 || report.updated > 0,
    );
    const notImported = files.slice(landed).map((file) => file.name);

    const invalidateStatements = async (): Promise<void> => {
      if (reports.length === 0) {
        return;
      }

      await queryClient.invalidateQueries({
        queryKey: QUERY_KEYS.statements.all,
      });
    };

    const refuseNothingStored = async (): Promise<StorageRefusal> => {
      const discarded = createdRow ? await discardSourceRow(source.id) : false;

      await queryClient.invalidateQueries({
        queryKey: QUERY_KEYS.sources.all,
      });

      if (!discarded) {
        await invalidateStatements();
      }

      return storageRefusal();
    };

    if (failed && !stored) {
      return await refuseNothingStored();
    }

    let stamped = true;

    try {
      await recordDelivery(source.id, now);
    } catch {
      stamped = false;
    }

    if (!stamped && !failed && !stored) {
      return await refuseNothingStored();
    }

    if (failed || !stamped) {
      void noteStorageWrite();
      await queryClient.invalidateQueries({
        queryKey: QUERY_KEYS.ledger.all,
      });
      await queryClient.invalidateQueries({
        queryKey: QUERY_KEYS.sources.all,
      });
      await invalidateStatements();

      return {
        ok: false,
        reason: "partial",
        source,
        reports,
        notImported: failed ? notImported : [],
      };
    }

    void noteStorageWrite();

    const receiptFailures = await runWalletReceiptsBatch({ wallets, now });

    await queryClient.invalidateQueries({
      queryKey: QUERY_KEYS.ledger.all,
    });
    await queryClient.invalidateQueries({
      queryKey: QUERY_KEYS.sources.all,
    });
    await invalidateStatements();

    return { ok: true, source, reports, receiptFailures };
  };

  const submitStrikeCsv = (input: {
    files: readonly File[];
    account: Source | null;
    label: string;
  }): Promise<CsvStatementSubmission> =>
    submitStatementCsv({ ...input, kind: "strike" });

  const submitCoinbaseCsv = (input: {
    files: readonly File[];
    account: Source | null;
    label: string;
  }): Promise<CsvStatementSubmission> =>
    submitStatementCsv({ ...input, kind: "coinbase" });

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
      beginWalletSource({
        label,
        descriptor,
        scriptType: validation.scriptType,
      }),
    );

    if (!creation.ok) {
      return creation;
    }

    const pending = creation.source;
    const run = await runWalletScan({
      walletId: pending.id,
      extend: false,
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

  return {
    submitStrikeKey,
    submitStrikeCsv,
    submitCoinbaseCsv,
    submitWalletDescriptor,
  };
};
