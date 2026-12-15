"use client";

import { useQueryClient } from "@tanstack/react-query";
import type { Source } from "@zk-sats/core";
import { KeyRound } from "lucide-react";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { PendingConfirmDialog } from "@/components/pending-confirm-dialog";
import { StorageWriteError } from "@/components/storage-write-error";
import { Button } from "@/components/ui";
import {
  AlertDialogDescription,
  AlertDialogHeader,
  AlertDialogMedia,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { type StrikeKeyPresence, useStrikeKeyPresence } from "@/hooks";
import { usePendingSubmission } from "@/hooks/use-pending-submission";
import { forgetSessionStrikeKey, QUERY_KEYS } from "@/lib";
import { forgetStrikeKey } from "@/lib/db";
import { StrikeKeyForm } from "./strike-key-form";

type SourceApiKeyTabProps = {
  source: Source;
};

const presenceKey = (
  presence: StrikeKeyPresence,
): "persisted" | "sessionOnly" | "none" =>
  presence === "session-only" ? "sessionOnly" : presence;

export const SourceApiKeyTab = ({ source }: Readonly<SourceApiKeyTabProps>) => {
  const t = useTranslations("Sources.apiKeyTab");
  const queryClient = useQueryClient();
  const presence = useStrikeKeyPresence(source.id);
  const [showForm, setShowForm] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [storageError, setStorageError] = useState(false);
  const { isPending, run } = usePendingSubmission();

  if (source.kind === "coinbase") {
    return (
      <p data-testid="source-api-key-coinbase" className="text-sm">
        {t("coinbaseUnavailable")}
      </p>
    );
  }

  const handleAddKey = (): void => {
    setShowForm(true);
  };

  const handleKeyAdded = (): void => {
    setShowForm(false);
  };

  const handleRemove = async (): Promise<void> => {
    try {
      await forgetStrikeKey(source.id);
    } catch {
      setStorageError(true);
      return;
    }

    forgetSessionStrikeKey(source.id);
    await queryClient.invalidateQueries({
      queryKey: QUERY_KEYS.strikeKeys.all,
    });
    setStorageError(false);
    setConfirmOpen(false);
  };

  const handleConfirmRemove = (): void => {
    void run(handleRemove);
  };

  const handleOpenRemove = (): void => {
    setStorageError(false);
    setConfirmOpen(true);
  };

  return (
    <div
      data-testid="source-api-key-tab"
      className="flex flex-col items-start gap-3"
    >
      <p data-testid="source-api-key-state" className="text-sm">
        {t(presenceKey(presence))}
      </p>
      {showForm ? (
        <div className="w-full">
          <StrikeKeyForm boundAccount={source} onDone={handleKeyAdded} />
        </div>
      ) : presence === "none" ? (
        <Button
          type="button"
          size="sm"
          data-testid="source-api-key-add"
          onClick={handleAddKey}
        >
          {t("add")}
        </Button>
      ) : (
        <Button
          type="button"
          size="sm"
          variant="outline"
          data-testid="source-api-key-add"
          disabled
        >
          {t("add")}
        </Button>
      )}
      {presence === "none" || showForm ? null : (
        <Button
          type="button"
          size="sm"
          variant="outline"
          data-testid="source-api-key-remove"
          onClick={handleOpenRemove}
        >
          <KeyRound className="size-4" aria-hidden="true" />
          {t("remove")}
        </Button>
      )}
      <PendingConfirmDialog
        cancelLabel={t("removeCancel")}
        confirmLabel={t("removeConfirm")}
        confirmTestId="source-api-key-remove-confirm"
        dialogTestId="source-api-key-remove-dialog"
        isPending={isPending}
        onConfirm={handleConfirmRemove}
        onOpenChange={setConfirmOpen}
        open={confirmOpen}
        pendingLabel={t("removePending")}
      >
        <AlertDialogHeader>
          <AlertDialogMedia className="bg-destructive/10 text-destructive">
            <KeyRound aria-hidden="true" />
          </AlertDialogMedia>
          <AlertDialogTitle>{t("removeTitle")}</AlertDialogTitle>
          <AlertDialogDescription>
            {t("removeDescription")}
          </AlertDialogDescription>
        </AlertDialogHeader>
        {storageError ? (
          <StorageWriteError testId="source-api-key-write-error" />
        ) : null}
      </PendingConfirmDialog>
    </div>
  );
};
