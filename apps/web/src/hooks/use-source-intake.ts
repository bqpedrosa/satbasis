import { useQueryClient } from "@tanstack/react-query";
import type {
  AccountType,
  CsvImportReport,
  DescriptorValidation,
  Source,
  WalletScan,
} from "@zk-sats/core";
import {
  QUERY_KEYS,
  type StrikeKeyValidation,
  scanWalletDescriptor,
  validateStrikeKey,
  validateWalletDescriptor,
} from "@/lib";
import { importStrikeCsv, readCsvFile, saveStrikeKey } from "@/lib/db";
import { addWalletSource } from "@/lib/sources-store";
import { useAddSource } from "./use-add-source";

export type StrikeKeySubmission =
  | { ok: true; source: Source }
  | { ok: false; validation: StrikeKeyValidation };

export type StrikeCsvSubmission = {
  source: Source;
  reports: CsvImportReport[];
};

export type WalletDescriptorSubmission =
  | { ok: true; source: Source; scan: WalletScan }
  | { ok: false; validation: DescriptorValidation };

export const useSourceIntake = () => {
  const addSource = useAddSource();
  const queryClient = useQueryClient();

  const submitStrikeKey = async ({
    apiKey,
    label,
    optIn,
  }: {
    apiKey: string;
    label: string;
    optIn: boolean;
  }): Promise<StrikeKeySubmission> => {
    const validation = await validateStrikeKey(apiKey);

    if (!validation.valid) {
      return { ok: false, validation };
    }

    const source = await addSource.mutateAsync({ kind: "strike-api", label });

    if (optIn) {
      await saveStrikeKey(source.id, apiKey);
    }

    return { ok: true, source };
  };

  const submitStrikeCsv = async ({
    files,
    label,
  }: {
    files: readonly File[];
    label: string;
  }): Promise<StrikeCsvSubmission> => {
    const source = await addSource.mutateAsync({ kind: "strike-csv", label });
    const importFiles = await Promise.all(files.map(readCsvFile));
    const reports = await importStrikeCsv(importFiles, {
      sourceId: source.id,
      sourceLabel: source.label,
    });

    await queryClient.invalidateQueries({
      queryKey: QUERY_KEYS.ledger.all,
    });

    return { source, reports };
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
      return { ok: false, validation };
    }

    const scan = await scanWalletDescriptor(onProgress);
    const source = await addWalletSource({ descriptor, label });

    await queryClient.invalidateQueries({
      queryKey: QUERY_KEYS.sources.all,
    });

    return { ok: true, source, scan };
  };

  return { submitStrikeKey, submitStrikeCsv, submitWalletDescriptor };
};
