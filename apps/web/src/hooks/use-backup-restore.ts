import { useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { noteStorageWrite } from "@/lib";
import { RestoreError, type RestoreFailure, restoreBackup } from "@/lib/backup";

export const useBackupRestore = () => {
  const queryClient = useQueryClient();
  const [failure, setFailure] = useState<RestoreFailure | null>(null);
  const [isPending, setIsPending] = useState(false);

  const resetFailure = (): void => {
    setFailure(null);
  };

  const restore = async (file: File, passphrase: string): Promise<boolean> => {
    setIsPending(true);
    setFailure(null);

    try {
      const bytes = new Uint8Array(await file.arrayBuffer());

      await restoreBackup(bytes, passphrase);
      void noteStorageWrite();
      queryClient.clear();

      return true;
    } catch (error) {
      setFailure(error instanceof RestoreError ? error.reason : "failed");

      return false;
    } finally {
      setIsPending(false);
    }
  };

  return { failure, isPending, resetFailure, restoreBackup: restore };
};
