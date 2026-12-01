"use client";

import type { ReactNode } from "react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

type SourceDialogProps = {
  testId: string;
  closeLabel: string;
  title: string;
  description: string;
  onOpenChange: (open: boolean) => void;
};

export const SourceDialog = ({
  testId,
  closeLabel,
  title,
  description,
  onOpenChange,
  children,
}: Readonly<SourceDialogProps & { children: ReactNode }>) => (
  <Dialog open onOpenChange={onOpenChange}>
    <DialogContent data-testid={testId} closeLabel={closeLabel}>
      <DialogHeader>
        <DialogTitle>{title}</DialogTitle>
        <DialogDescription>{description}</DialogDescription>
      </DialogHeader>
      {children}
    </DialogContent>
  </Dialog>
);
