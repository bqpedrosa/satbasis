"use client";

import { Download, Upload } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useId, useState } from "react";
import {
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  Input,
} from "@/components/ui";
import { Dialog } from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { useBackupExport, useBackupRestore } from "@/hooks";
import { usePreferences } from "@/hooks/use-preferences";
import { formatDate } from "@/lib";
import type { RestoreFailure } from "@/lib/backup";
import { getBackupAgeDays } from "../_lib/settings";
import { BackupDialog } from "./backup-dialog";

type BackupFlow = "export" | "restore";

const RESTORE_MESSAGE_KEYS = {
  "unsupported-version": "restoreErrorVersion",
  corrupt: "restoreErrorCorrupt",
  unreadable: "restoreErrorUnreadable",
  "insecure-context": "restoreErrorInsecureContext",
  failed: "restoreErrorFailed",
} as const satisfies Record<RestoreFailure, string>;

export const BackupCard = () => {
  const t = useTranslations("Settings.backup");
  const locale = useLocale();
  const { lastBackupAt } = usePreferences();
  const {
    error,
    exportBackup,
    failure: exportFailure,
    isPending,
    resetError,
  } = useBackupExport();
  const {
    failure,
    isPending: isRestoring,
    resetFailure,
    restoreBackup,
  } = useBackupRestore();
  const passphraseId = useId();
  const confirmationId = useId();
  const restorePassphraseId = useId();
  const restoreFileId = useId();
  const [flow, setFlow] = useState<BackupFlow | null>(null);
  const [passphrase, setPassphrase] = useState("");
  const [confirmation, setConfirmation] = useState("");
  const [restorePassphrase, setRestorePassphrase] = useState("");
  const [restoreFile, setRestoreFile] = useState<File | null>(null);

  const mismatch = confirmation.length > 0 && passphrase !== confirmation;
  const canSubmit =
    passphrase.length > 0 && confirmation.length > 0 && !mismatch;
  const canRestore = restoreFile !== null && restorePassphrase.length > 0;

  const lastBackupText =
    lastBackupAt === null
      ? t("never")
      : t("age", { count: getBackupAgeDays(lastBackupAt, Date.now()) });
  const lastBackupDate =
    lastBackupAt === null
      ? null
      : formatDate(lastBackupAt, locale, { dateStyle: "medium" });

  const handleClose = () => {
    setFlow(null);
    setPassphrase("");
    setConfirmation("");
    setRestorePassphrase("");
    setRestoreFile(null);
    resetError();
    resetFailure();
  };

  const handleExport = async () => {
    const exported = await exportBackup(passphrase);

    if (exported) {
      handleClose();
    }
  };

  const handleRestore = async () => {
    if (restoreFile === null) {
      return;
    }

    const restored = await restoreBackup(restoreFile, restorePassphrase);

    if (restored) {
      handleClose();
    }
  };

  return (
    <Card data-testid="settings-backup">
      <CardHeader>
        <CardTitle>{t("title")}</CardTitle>
        <CardDescription>{t("description")}</CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        <div className="flex flex-col gap-1">
          <span className="text-xs text-muted-foreground">
            {t("lastBackup")}
          </span>
          <span data-testid="backup-last" className="text-sm font-medium">
            {lastBackupText}
          </span>
          {lastBackupDate === null ? null : (
            <span className="text-xs text-muted-foreground">
              {lastBackupDate}
            </span>
          )}
        </div>
        <div className="flex flex-wrap gap-2">
          <Button
            type="button"
            size="sm"
            variant="outline"
            data-testid="backup-export"
            onClick={() => {
              resetError();
              setFlow("export");
            }}
          >
            <Download className="size-4" aria-hidden="true" />
            {t("export")}
          </Button>
          <Button
            type="button"
            size="sm"
            variant="outline"
            data-testid="backup-restore"
            onClick={() => {
              resetFailure();
              setFlow("restore");
            }}
          >
            <Upload className="size-4" aria-hidden="true" />
            {t("restore")}
          </Button>
        </div>
        <p
          data-testid="backup-not-encrypted"
          className="text-xs text-muted-foreground"
        >
          {t("notEncrypted")}
        </p>
      </CardContent>

      <Dialog
        open={flow !== null}
        onOpenChange={(open) => {
          if (!open) {
            handleClose();
          }
        }}
      >
        {flow === "restore" ? (
          <BackupDialog
            testId="backup-restore-dialog"
            closeLabel={t("cancel")}
            title={t("restoreTitle")}
            description={t("restoreDescription")}
            cancelTestId="backup-restore-cancel"
            cancelLabel={t("cancel")}
            onCancel={handleClose}
            onSubmit={() => {
              void handleRestore();
            }}
            submitTestId="backup-restore-submit"
            submitLabel={t("restoreConfirm")}
            submitDisabled={!canRestore || isRestoring}
          >
            <div className="flex flex-col gap-2">
              <Label htmlFor={restoreFileId}>{t("restoreFileLabel")}</Label>
              <Input
                id={restoreFileId}
                type="file"
                accept=".satbasis,.zksats"
                data-testid="backup-restore-file"
                onChange={(event) =>
                  setRestoreFile(event.target.files?.[0] ?? null)
                }
              />
            </div>
            <div className="flex flex-col gap-2">
              <Label htmlFor={restorePassphraseId}>
                {t("passphraseLabel")}
              </Label>
              <Input
                id={restorePassphraseId}
                type="password"
                autoComplete="current-password"
                spellCheck={false}
                value={restorePassphrase}
                data-testid="backup-restore-passphrase"
                onChange={(event) => setRestorePassphrase(event.target.value)}
              />
            </div>
            <p
              data-testid="backup-restore-notice"
              className="text-xs text-muted-foreground"
            >
              {t("restoreSafety")}
            </p>
            {failure === null ? null : (
              <p
                role="alert"
                data-testid="backup-restore-error"
                className="text-xs text-destructive"
              >
                {t(RESTORE_MESSAGE_KEYS[failure])}
              </p>
            )}
          </BackupDialog>
        ) : null}

        {flow === "export" ? (
          <BackupDialog
            testId="backup-export-dialog"
            closeLabel={t("cancel")}
            title={t("exportTitle")}
            description={t("exportDescription")}
            cancelTestId="backup-export-cancel"
            cancelLabel={t("cancel")}
            onCancel={handleClose}
            onSubmit={() => {
              void handleExport();
            }}
            submitTestId="backup-export-submit"
            submitLabel={t("exportConfirm")}
            submitDisabled={!canSubmit || isPending}
          >
            <div className="flex flex-col gap-2">
              <Label htmlFor={passphraseId}>{t("passphraseLabel")}</Label>
              <Input
                id={passphraseId}
                type="password"
                autoComplete="new-password"
                spellCheck={false}
                value={passphrase}
                data-testid="backup-passphrase"
                onChange={(event) => setPassphrase(event.target.value)}
              />
            </div>
            <div className="flex flex-col gap-2">
              <Label htmlFor={confirmationId}>{t("confirmLabel")}</Label>
              <Input
                id={confirmationId}
                type="password"
                autoComplete="new-password"
                spellCheck={false}
                value={confirmation}
                aria-invalid={mismatch}
                data-testid="backup-passphrase-confirm"
                onChange={(event) => setConfirmation(event.target.value)}
              />
            </div>
            {mismatch ? (
              <p
                role="alert"
                data-testid="backup-mismatch"
                className="text-xs text-destructive"
              >
                {t("mismatch")}
              </p>
            ) : null}
            {error ? (
              <p
                role="alert"
                data-testid="backup-error"
                className="text-xs text-destructive"
              >
                {exportFailure === "insecure-context"
                  ? t("exportErrorInsecureContext")
                  : t("error")}
              </p>
            ) : null}
            <p className="text-xs text-muted-foreground">
              {t("notRecoverable")}
            </p>
          </BackupDialog>
        ) : null}
      </Dialog>
    </Card>
  );
};
