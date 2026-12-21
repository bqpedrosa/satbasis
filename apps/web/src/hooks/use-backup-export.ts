import { useState } from "react";
import { noteStorageWrite, setLastBackupAt } from "@/lib";
import {
  createBackup,
  downloadBackup,
  InsecureContextError,
} from "@/lib/backup";

export type BackupExportFailure = "insecure-context" | "failed";

export const useBackupExport = () => {
  const [isPending, setIsPending] = useState(false);
  const [failure, setFailure] = useState<BackupExportFailure | null>(null);

  const exportBackup = async (passphrase: string): Promise<boolean> => {
    setIsPending(true);
    setFailure(null);

    try {
      const { fileName, bytes } = await createBackup(passphrase);

      downloadBackup(fileName, bytes);
      setLastBackupAt(Date.now());
      void noteStorageWrite();

      return true;
    } catch (error) {
      setFailure(
        error instanceof InsecureContextError ? "insecure-context" : "failed",
      );

      return false;
    } finally {
      setIsPending(false);
    }
  };

  const resetError = (): void => {
    setFailure(null);
  };

  return {
    error: failure !== null,
    exportBackup,
    failure,
    isPending,
    resetError,
  };
};
