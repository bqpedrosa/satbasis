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

type RemoveSourceDialogProps = {
  source: Source | null;
  onOpenChange: (open: boolean) => void;
  onConfirm: () => void;
};

export const RemoveSourceDialog = ({
  source,
  onOpenChange,
  onConfirm,
}: Readonly<RemoveSourceDialogProps>) => {
  const t = useTranslations("Sources");

  return (
    <AlertDialog open={source !== null} onOpenChange={onOpenChange}>
      <AlertDialogContent data-testid="remove-source-dialog">
        <AlertDialogHeader>
          <AlertDialogMedia className="bg-destructive/10 text-destructive">
            <Trash2 aria-hidden="true" />
          </AlertDialogMedia>
          <AlertDialogTitle>
            {t("removeTitle", { label: source?.label ?? "" })}
          </AlertDialogTitle>
          <AlertDialogDescription>
            {t("removeDescription")}
          </AlertDialogDescription>
        </AlertDialogHeader>
        {source?.kind === "strike-api" ? (
          <Alert variant="destructive">
            <AlertDescription data-testid="remove-source-revoke">
              {t("removeRevoke")}
            </AlertDescription>
          </Alert>
        ) : null}
        <AlertDialogFooter>
          <AlertDialogCancel>{t("removeCancel")}</AlertDialogCancel>
          <AlertDialogAction
            data-testid="remove-source-confirm"
            onClick={onConfirm}
          >
            {t("removeConfirm")}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
};
