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
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { useBackupExport } from "@/hooks";
import { usePreferences } from "@/hooks/use-preferences";
import { formatDate } from "@/lib";
import { getBackupAgeDays } from "../_lib/settings";

type BackupFlow = "export" | "restore";

export const BackupCard = () => {
  const t = useTranslations("Settings.backup");
  const locale = useLocale();
  const { lastBackupAt } = usePreferences();
  const { error, exportBackup, isPending, resetError } = useBackupExport();
  const passphraseId = useId();
  const confirmationId = useId();
  const [flow, setFlow] = useState<BackupFlow | null>(null);
  const [passphrase, setPassphrase] = useState("");
  const [confirmation, setConfirmation] = useState("");

  const mismatch = confirmation.length > 0 && passphrase !== confirmation;
  const canSubmit =
    passphrase.length > 0 && confirmation.length > 0 && !mismatch;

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
    resetError();
  };

  const handleExport = async () => {
    const exported = await exportBackup(passphrase);

    if (exported) {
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
            onClick={() => setFlow("restore")}
          >
            <Upload className="size-4" aria-hidden="true" />
            {t("restore")}
          </Button>
        </div>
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
          <DialogContent
            data-testid="backup-not-wired"
            closeLabel={t("notWiredClose")}
          >
            <DialogHeader>
              <DialogTitle>{t("restoreTitle")}</DialogTitle>
              <DialogDescription>{t("notWiredBody")}</DialogDescription>
            </DialogHeader>
            <DialogFooter>
              <Button
                type="button"
                size="sm"
                data-testid="backup-not-wired-close"
                onClick={handleClose}
              >
                {t("notWiredClose")}
              </Button>
            </DialogFooter>
          </DialogContent>
        ) : null}

        {flow === "export" ? (
          <DialogContent
            data-testid="backup-export-dialog"
            closeLabel={t("cancel")}
          >
            <form
              className="flex flex-col gap-4"
              onSubmit={(event) => {
                event.preventDefault();
                void handleExport();
              }}
            >
              <DialogHeader>
                <DialogTitle>{t("exportTitle")}</DialogTitle>
                <DialogDescription>{t("exportDescription")}</DialogDescription>
              </DialogHeader>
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
                  {t("error")}
                </p>
              ) : null}
              <p className="text-xs text-muted-foreground">
                {t("notRecoverable")}
              </p>
              <DialogFooter>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  data-testid="backup-export-cancel"
                  onClick={handleClose}
                >
                  {t("cancel")}
                </Button>
                <Button
                  type="submit"
                  size="sm"
                  data-testid="backup-export-submit"
                  disabled={!canSubmit || isPending}
                >
                  {t("exportConfirm")}
                </Button>
              </DialogFooter>
            </form>
          </DialogContent>
        ) : null}
      </Dialog>
    </Card>
  );
};
