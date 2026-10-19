"use client";

import { useQueryClient } from "@tanstack/react-query";
import { Trash2 } from "lucide-react";
import { useTranslations } from "next-intl";
import { useTheme } from "next-themes";
import { useState } from "react";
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
import { clearLocalData } from "@/lib";

export const DeleteDataCard = () => {
  const t = useTranslations("Settings.danger");
  const queryClient = useQueryClient();
  const { setTheme } = useTheme();
  const [open, setOpen] = useState(false);
  const [storageError, setStorageError] = useState(false);

  const handleConfirm = async () => {
    try {
      await clearLocalData();
    } catch {
      setStorageError(true);
      return;
    }

    queryClient.clear();
    setTheme("system");
    setStorageError(false);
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
            setStorageError(false);
            setOpen(true);
          }}
        >
          <Trash2 className="size-4" aria-hidden="true" />
          {t("action")}
        </Button>
      </CardContent>

      <AlertDialog open={open} onOpenChange={setOpen}>
        <AlertDialogContent data-testid="settings-delete-dialog">
          <AlertDialogHeader>
            <AlertDialogMedia className="bg-destructive/10 text-destructive">
              <Trash2 aria-hidden="true" />
            </AlertDialogMedia>
            <AlertDialogTitle>{t("confirmTitle")}</AlertDialogTitle>
            <AlertDialogDescription>
              {t("confirmDescription")}
            </AlertDialogDescription>
          </AlertDialogHeader>
          {storageError ? (
            <StorageWriteError testId="settings-delete-error" />
          ) : null}
          <AlertDialogFooter>
            <AlertDialogCancel>{t("confirmCancel")}</AlertDialogCancel>
            <AlertDialogAction
              data-testid="settings-delete-confirm"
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
