"use client";

import type { ReactNode } from "react";
import { Button } from "@/components/ui";
import {
  DialogBody,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

type BackupDialogProps = {
  cancelLabel: string;
  cancelTestId: string;
  children: ReactNode;
  closeLabel: string;
  description: string;
  onCancel: () => void;
  onSubmit: () => void;
  submitDisabled: boolean;
  submitLabel: string;
  submitTestId: string;
  testId: string;
  title: string;
};

export const BackupDialog = ({
  cancelLabel,
  cancelTestId,
  children,
  closeLabel,
  description,
  onCancel,
  onSubmit,
  submitDisabled,
  submitLabel,
  submitTestId,
  testId,
  title,
}: Readonly<BackupDialogProps>) => {
  return (
    <DialogContent data-testid={testId} closeLabel={closeLabel}>
      <form
        className="flex min-h-0 flex-1 flex-col gap-4"
        onSubmit={(event) => {
          event.preventDefault();
          onSubmit();
        }}
      >
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>{description}</DialogDescription>
        </DialogHeader>
        <DialogBody className="flex flex-col gap-4">{children}</DialogBody>
        <DialogFooter>
          <Button
            type="button"
            size="sm"
            variant="outline"
            data-testid={cancelTestId}
            onClick={onCancel}
          >
            {cancelLabel}
          </Button>
          <Button
            type="submit"
            size="sm"
            data-testid={submitTestId}
            disabled={submitDisabled}
          >
            {submitLabel}
          </Button>
        </DialogFooter>
      </form>
    </DialogContent>
  );
};
