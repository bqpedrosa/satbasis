"use client";

import { Trash2 } from "lucide-react";
import { useTranslations } from "next-intl";
import { PendingConfirmDialog } from "@/components/pending-confirm-dialog";
import { StorageWriteError } from "@/components/storage-write-error";
import {
  AlertDialogDescription,
  AlertDialogHeader,
  AlertDialogMedia,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";

type DeleteLedgerEventDialogProps = {
  onOpenChange: (open: boolean) => void;
  onConfirm: () => void;
  isPending: boolean;
  isError: boolean;
};

export const DeleteLedgerEventDialog = ({
  onOpenChange,
  onConfirm,
  isPending,
  isError,
}: Readonly<DeleteLedgerEventDialogProps>) => {
  const t = useTranslations("Activity");

  return (
    <PendingConfirmDialog
      cancelLabel={t("delete.cancel")}
      confirmLabel={t("delete.confirm")}
      confirmTestId="activity-delete-confirm"
      dialogTestId="activity-delete-dialog"
      isPending={isPending}
      onConfirm={onConfirm}
      onOpenChange={onOpenChange}
      open
      pendingLabel={t("delete.confirm")}
    >
      <AlertDialogHeader>
        <AlertDialogMedia className="bg-destructive/10 text-destructive">
          <Trash2 aria-hidden="true" />
        </AlertDialogMedia>
        <AlertDialogTitle>{t("delete.title")}</AlertDialogTitle>
        <AlertDialogDescription>
          {t("delete.description")}
        </AlertDialogDescription>
      </AlertDialogHeader>
      {isError ? <StorageWriteError testId="activity-delete-error" /> : null}
    </PendingConfirmDialog>
  );
};
