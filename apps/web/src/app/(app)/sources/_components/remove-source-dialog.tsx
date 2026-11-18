"use client";

import type { Source } from "@zk-sats/core";
import { Trash2 } from "lucide-react";
import { useTranslations } from "next-intl";
import { StorageWriteError } from "@/components/storage-write-error";
import { Alert, AlertDescription, Button } from "@/components/ui";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogMedia,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { useSourceEventCount, useStrikeKeySourceIds } from "@/hooks";

type RemoveSourceDialogProps = {
  source: Source;
  onOpenChange: (open: boolean) => void;
  onConfirm: () => void;
  isPending: boolean;
  isError: boolean;
};

export const RemoveSourceDialog = ({
  source,
  onOpenChange,
  onConfirm,
  isPending,
  isError,
}: Readonly<RemoveSourceDialogProps>) => {
  const t = useTranslations("Sources");
  const eventCount = useSourceEventCount(source.id);
  const keySourceIds = useStrikeKeySourceIds();
  const hasStoredKey = (keySourceIds.data ?? []).includes(source.id);
  const isRemovable = eventCount.status === "settled" && eventCount.count === 0;

  return (
    <AlertDialog open onOpenChange={onOpenChange}>
      <AlertDialogContent data-testid="remove-source-dialog">
        <AlertDialogHeader>
          <AlertDialogMedia className="bg-destructive/10 text-destructive">
            <Trash2 aria-hidden="true" />
          </AlertDialogMedia>
          <AlertDialogTitle>
            {t("removeTitle", { label: source.label })}
          </AlertDialogTitle>
          <AlertDialogDescription>
            {eventCount.status === "checking"
              ? t("removeChecking")
              : eventCount.status === "failed"
                ? t("removeCountFailed")
                : eventCount.count > 0
                  ? t("removeDescription", { count: eventCount.count })
                  : t("removeAllowedDescription")}
          </AlertDialogDescription>
        </AlertDialogHeader>
        {hasStoredKey ? (
          <Alert variant="destructive">
            <AlertDescription data-testid="remove-source-revoke">
              {t("removeRevoke")}
            </AlertDescription>
          </Alert>
        ) : null}
        {isError ? (
          <StorageWriteError testId="remove-source-write-error" />
        ) : null}
        <AlertDialogFooter>
          <AlertDialogCancel>{t("removeCancel")}</AlertDialogCancel>
          {eventCount.status === "failed" ? (
            <Button
              type="button"
              variant="outline"
              data-testid="remove-source-count-retry"
              onClick={eventCount.retry}
            >
              {t("retry")}
            </Button>
          ) : null}
          {isRemovable ? (
            <AlertDialogAction
              data-testid="remove-source-confirm"
              disabled={isPending}
              onClick={onConfirm}
            >
              {t("removeConfirm")}
            </AlertDialogAction>
          ) : null}
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
};
