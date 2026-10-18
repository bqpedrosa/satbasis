import { type BackupDeps, readBackupPayload } from "./assembly";
import { type BackupBytes, encryptBackup } from "./codec";

export type CreateBackupOptions = {
  deps?: Partial<BackupDeps>;
  iterations?: number;
  now?: number;
};

export const backupFileName = (exportedAt: number): string => {
  const date = new Date(exportedAt);
  const day = `${date.getUTCFullYear()}-${String(
    date.getUTCMonth() + 1,
  ).padStart(2, "0")}-${String(date.getUTCDate()).padStart(2, "0")}`;

  return `zk-sats-backup-${day}.zksats`;
};

export const createBackup = async (
  passphrase: string,
  options: CreateBackupOptions = {},
): Promise<{ fileName: string; bytes: BackupBytes }> => {
  const exportedAt = options.now ?? Date.now();
  const payload = await readBackupPayload(options.deps);
  const bytes = await encryptBackup(payload, passphrase, {
    iterations: options.iterations,
    now: exportedAt,
  });

  return { fileName: backupFileName(exportedAt), bytes };
};
