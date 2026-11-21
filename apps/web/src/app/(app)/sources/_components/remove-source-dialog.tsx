"use client";

import type { Source } from "@zk-sats/core";
import { Trash2 } from "lucide-react";
import { useTranslations } from "next-intl";
import { Alert, AlertDescription } from "@/components/ui";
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
};

export const RemoveSourceDialog = ({
  source,
  onOpenChange,
  onConfirm,
}: Readonly<RemoveSourceDialogProps>) => {
  const t = useTranslations("Sources");
  const { count } = useSourceEventCount(source.id);
  const keySourceIds = useStrikeKeySourceIds();
  const isRefused = count !== undefined && count > 0;
  const hasStoredKey = (keySourceIds.data ?? []).includes(source.id);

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
            {count === undefined
              ? null
              : isRefused
                ? t("removeDescription", { count })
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
        <AlertDialogFooter>
          <AlertDialogCancel>{t("removeCancel")}</AlertDialogCancel>
          {isRefused || count === undefined ? null : (
            <AlertDialogAction
              data-testid="remove-source-confirm"
              onClick={onConfirm}
            >
              {t("removeConfirm")}
            </AlertDialogAction>
          )}
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
};
