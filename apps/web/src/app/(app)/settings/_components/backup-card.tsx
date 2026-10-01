"use client";

import { Download, Upload } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useState } from "react";
import {
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { usePreferences } from "@/hooks/use-preferences";
import { formatDate } from "@/lib";
import { getBackupAgeDays } from "../_lib/settings";

type BackupFlow = "export" | "restore";

export const BackupCard = () => {
  const t = useTranslations("Settings.backup");
  const locale = useLocale();
  const { lastBackupAt } = usePreferences();
  const [flow, setFlow] = useState<BackupFlow | null>(null);

  const lastBackupText =
    lastBackupAt === null
      ? t("never")
      : t("age", { count: getBackupAgeDays(lastBackupAt, Date.now()) });
  const lastBackupDate =
    lastBackupAt === null
      ? null
      : formatDate(lastBackupAt, locale, { dateStyle: "medium" });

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
            onClick={() => setFlow("export")}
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
            setFlow(null);
          }
        }}
      >
        <DialogContent
          data-testid="backup-not-wired"
          closeLabel={t("notWiredClose")}
        >
          <DialogHeader>
            <DialogTitle>
              {flow === "restore" ? t("restoreTitle") : t("exportTitle")}
            </DialogTitle>
            <DialogDescription>{t("notWiredBody")}</DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button
              type="button"
              size="sm"
              data-testid="backup-not-wired-close"
              onClick={() => setFlow(null)}
            >
              {t("notWiredClose")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </Card>
  );
};
