"use client";

import { useQueryClient } from "@tanstack/react-query";
import { Trash2 } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useState } from "react";
import { PendingConfirmDialog } from "@/components/pending-confirm-dialog";
import { StateAlert } from "@/components/state-alert";
import { StorageWriteError } from "@/components/storage-write-error";
import { useTheme } from "@/components/theme-provider";
import {
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui";
import {
  AlertDialogDescription,
  AlertDialogHeader,
  AlertDialogMedia,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { usePendingSubmission } from "@/hooks/use-pending-submission";
import {
  clearLocalData,
  formatList,
  isLocalDataClearError,
  type LocalDataClearPart,
  QUERY_KEYS,
} from "@/lib";

const REMOVED_QUERY_KEYS = {
  preferences: null,
  locale: null,
  ledger: QUERY_KEYS.ledger.all,
  deposits: null,
  sources: QUERY_KEYS.sources.all,
  statements: QUERY_KEYS.statements.all,
  strikeKeys: QUERY_KEYS.strikeKeys.all,
  chainState: QUERY_KEYS.wallets.all,
  prices: QUERY_KEYS.price.all,
  fxSeries: QUERY_KEYS.fx.all,
  reconciliations: QUERY_KEYS.reconciliations.all,
  persistence: null,
} satisfies Record<LocalDataClearPart, readonly unknown[] | null>;

export const DeleteDataCard = () => {
  const t = useTranslations("Settings.danger");
  const locale = useLocale();
  const queryClient = useQueryClient();
  const { setTheme } = useTheme();
  const [open, setOpen] = useState(false);
  const [removed, setRemoved] = useState<readonly LocalDataClearPart[] | null>(
    null,
  );
  const { isPending, run } = usePendingSubmission();

  const partialMessage = !removed?.length
    ? null
    : t("partial", {
        removed: formatList(
          removed.map((part) => t(`removed.${part}`)),
          locale,
        ),
      });

  const handleConfirm = async () => {
    try {
      await clearLocalData();
    } catch (error) {
      const removedParts = isLocalDataClearError(error) ? error.removed : [];

      for (const part of removedParts) {
        const queryKey = REMOVED_QUERY_KEYS[part];

        if (queryKey !== null) {
          queryClient.removeQueries({ queryKey });
        }
      }

      setRemoved(removedParts);

      return;
    }

    queryClient.clear();
    setTheme("system");
    setRemoved(null);
    setOpen(false);
  };

  return (
    <Card data-testid="settings-delete" className="ring-destructive/30">
      <CardHeader>
        <CardTitle>{t("title")}</CardTitle>
        <CardDescription>{t("description")}</CardDescription>
      </CardHeader>
      <CardContent>
        <Button
          type="button"
          size="sm"
          variant="destructive"
          data-testid="settings-delete-open"
          onClick={() => {
            setRemoved(null);
            setOpen(true);
          }}
        >
          <Trash2 className="size-4" aria-hidden="true" />
          {t("action")}
        </Button>
      </CardContent>

      <PendingConfirmDialog
        cancelLabel={t("confirmCancel")}
        confirmLabel={t("confirmAction")}
        confirmTestId="settings-delete-confirm"
        dialogTestId="settings-delete-dialog"
        isPending={isPending}
        onConfirm={() => {
          void run(handleConfirm);
        }}
        onOpenChange={setOpen}
        open={open}
        pendingLabel={t("confirmPending")}
      >
        <AlertDialogHeader>
          <AlertDialogMedia className="bg-destructive/10 text-destructive">
            <Trash2 aria-hidden="true" />
          </AlertDialogMedia>
          <AlertDialogTitle>{t("confirmTitle")}</AlertDialogTitle>
          <AlertDialogDescription>
            {t("confirmDescription")}
          </AlertDialogDescription>
        </AlertDialogHeader>
        {removed?.length === 0 ? (
          <StorageWriteError testId="settings-delete-error" />
        ) : null}
        {partialMessage === null ? null : (
          <StateAlert
            testId="settings-delete-partial"
            message={partialMessage}
            className="text-xs text-destructive"
          />
        )}
      </PendingConfirmDialog>
    </Card>
  );
};
