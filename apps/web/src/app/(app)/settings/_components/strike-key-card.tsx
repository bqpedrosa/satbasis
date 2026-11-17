"use client";

import { useQueryClient } from "@tanstack/react-query";
import { KeyRound } from "lucide-react";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { PendingConfirmDialog } from "@/components/pending-confirm-dialog";
import { StorageWriteError } from "@/components/storage-write-error";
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
import { useStrikeKeySourceIds } from "@/hooks";
import { usePendingSubmission } from "@/hooks/use-pending-submission";
import { QUERY_KEYS } from "@/lib";
import { forgetStrikeKey } from "@/lib/db";

export const StrikeKeyCard = () => {
  const t = useTranslations("Settings.strikeKey");
  const queryClient = useQueryClient();
  const keySourceIds = useStrikeKeySourceIds();
  const [open, setOpen] = useState(false);
  const [storageError, setStorageError] = useState(false);
  const { isPending, run } = usePendingSubmission();
  const storedSourceIds = keySourceIds.data ?? [];

  if (storedSourceIds.length === 0) {
    return null;
  }

  const handleConfirm = async () => {
    try {
      await Promise.all(
        storedSourceIds.map((sourceId) => forgetStrikeKey(sourceId)),
      );
    } catch {
      setStorageError(true);
      return;
    }

    await queryClient.invalidateQueries({
      queryKey: QUERY_KEYS.strikeKeys.all,
    });
    setStorageError(false);
    setOpen(false);
  };

  return (
    <Card data-testid="settings-strike-key">
      <CardHeader>
        <CardTitle>{t("title")}</CardTitle>
        <CardDescription>{t("description")}</CardDescription>
      </CardHeader>
      <CardContent>
        <Button
          type="button"
          size="sm"
          variant="outline"
          data-testid="settings-strike-key-forget"
          onClick={() => {
            setStorageError(false);
            setOpen(true);
          }}
        >
          <KeyRound className="size-4" aria-hidden="true" />
          {t("action")}
        </Button>
      </CardContent>

      <PendingConfirmDialog
        cancelLabel={t("confirmCancel")}
        confirmLabel={t("confirmAction")}
        confirmTestId="settings-strike-key-confirm"
        dialogTestId="settings-strike-key-dialog"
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
            <KeyRound aria-hidden="true" />
          </AlertDialogMedia>
          <AlertDialogTitle>{t("confirmTitle")}</AlertDialogTitle>
          <AlertDialogDescription>
            {t("confirmDescription")}
          </AlertDialogDescription>
        </AlertDialogHeader>
        {storageError ? (
          <StorageWriteError testId="settings-strike-key-error" />
        ) : null}
      </PendingConfirmDialog>
    </Card>
  );
};
