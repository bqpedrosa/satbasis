import { useState } from "react";
import { noteStorageWrite, setLastBackupAt } from "@/lib";
import { createBackup, downloadBackup } from "@/lib/backup";

export const useBackupExport = () => {
  const [isPending, setIsPending] = useState(false);
  const [error, setError] = useState(false);

  const exportBackup = async (passphrase: string): Promise<boolean> => {
    setIsPending(true);
    setError(false);

    try {
      const { fileName, bytes } = await createBackup(passphrase);

      downloadBackup(fileName, bytes);
      setLastBackupAt(Date.now());
      void noteStorageWrite();

      return true;
    } catch {
      setError(true);

      return false;
    } finally {
      setIsPending(false);
    }
  };

  const resetError = (): void => {
    setError(false);
  };

  return { error, exportBackup, isPending, resetError };
};
