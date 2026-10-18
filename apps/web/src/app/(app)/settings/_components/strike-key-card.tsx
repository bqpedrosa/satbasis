"use client";

import { useQueryClient } from "@tanstack/react-query";
import { KeyRound } from "lucide-react";
import { useTranslations } from "next-intl";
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
import { useStrikeKeySourceIds } from "@/hooks";
import { QUERY_KEYS } from "@/lib";
import { forgetStrikeKey } from "@/lib/db";

export const StrikeKeyCard = () => {
  const t = useTranslations("Settings.strikeKey");
  const queryClient = useQueryClient();
  const keySourceIds = useStrikeKeySourceIds();
  const [open, setOpen] = useState(false);
  const storedSourceIds = keySourceIds.data ?? [];

  if (storedSourceIds.length === 0) {
    return null;
  }

  const handleConfirm = async () => {
    await Promise.all(
      storedSourceIds.map((sourceId) => forgetStrikeKey(sourceId)),
    );
    await queryClient.invalidateQueries({
      queryKey: QUERY_KEYS.strikeKeys.all,
    });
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
          onClick={() => setOpen(true)}
        >
          <KeyRound className="size-4" aria-hidden="true" />
          {t("action")}
        </Button>
      </CardContent>

      <AlertDialog open={open} onOpenChange={setOpen}>
        <AlertDialogContent data-testid="settings-strike-key-dialog">
          <AlertDialogHeader>
            <AlertDialogMedia className="bg-destructive/10 text-destructive">
              <KeyRound aria-hidden="true" />
            </AlertDialogMedia>
            <AlertDialogTitle>{t("confirmTitle")}</AlertDialogTitle>
            <AlertDialogDescription>
              {t("confirmDescription")}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{t("confirmCancel")}</AlertDialogCancel>
            <AlertDialogAction
              data-testid="settings-strike-key-confirm"
              onClick={() => {
                void handleConfirm();
              }}
            >
              {t("confirmAction")}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </Card>
  );
};
