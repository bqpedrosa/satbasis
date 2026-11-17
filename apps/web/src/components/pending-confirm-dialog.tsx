"use client";

import { LoaderCircle } from "lucide-react";
import type { ReactNode } from "react";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogFooter,
} from "@/components/ui/alert-dialog";

type PendingConfirmDialogProps = {
  cancelLabel: string;
  children: ReactNode;
  confirmLabel: string;
  confirmTestId: string;
  dialogTestId: string;
  isPending: boolean;
  onConfirm: () => void;
  onOpenChange: (open: boolean) => void;
  open: boolean;
  pendingLabel: string;
};

export const PendingConfirmDialog = ({
  cancelLabel,
  children,
  confirmLabel,
  confirmTestId,
  dialogTestId,
  isPending,
  onConfirm,
  onOpenChange,
  open,
  pendingLabel,
}: Readonly<PendingConfirmDialogProps>) => {
  return (
    <AlertDialog
      open={open}
      onOpenChange={(next) => {
        if (!isPending) {
          onOpenChange(next);
        }
      }}
    >
      <AlertDialogContent data-testid={dialogTestId}>
        {children}
        <AlertDialogFooter>
          <AlertDialogCancel disabled={isPending}>
            {cancelLabel}
          </AlertDialogCancel>
          <AlertDialogAction
            data-testid={confirmTestId}
            disabled={isPending}
            aria-busy={isPending}
            onClick={onConfirm}
          >
            {isPending ? (
              <LoaderCircle
                className="size-4 animate-spin"
                aria-hidden="true"
                data-testid={`${confirmTestId}-spinner`}
              />
            ) : null}
            {isPending ? pendingLabel : confirmLabel}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
};
