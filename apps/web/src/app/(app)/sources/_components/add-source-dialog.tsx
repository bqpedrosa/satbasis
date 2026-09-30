"use client";

import { useTranslations } from "next-intl";
import { useId, useState } from "react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { INTAKE_KINDS, type IntakeKind } from "../_lib/sources";
import { StrikeCsvForm } from "./strike-csv-form";
import { StrikeKeyForm } from "./strike-key-form";
import { WalletDescriptorForm } from "./wallet-descriptor-form";

type AddSourceDialogProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
};

export const AddSourceDialog = ({
  open,
  onOpenChange,
}: Readonly<AddSourceDialogProps>) => {
  const t = useTranslations("Sources");
  const kindId = useId();
  const [kind, setKind] = useState<IntakeKind>("strike-api");
  const [resetKey, setResetKey] = useState(0);

  const items = INTAKE_KINDS.map((value) => ({
    value,
    label: t(`kinds.${value}`),
  }));

  const handleOpenChange = (next: boolean) => {
    if (!next) {
      setResetKey((current) => current + 1);
    }

    onOpenChange(next);
  };

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent
        closeLabel={t("close")}
        data-testid="add-source-dialog"
        className="max-h-[calc(100dvh-2rem)] overflow-y-auto"
      >
        <DialogHeader>
          <DialogTitle>{t("addTitle")}</DialogTitle>
          <DialogDescription>{t("addDescription")}</DialogDescription>
        </DialogHeader>
        <div className="flex flex-col gap-2">
          <Label htmlFor={kindId}>{t("kindField")}</Label>
          <Select
            items={items}
            value={kind}
            onValueChange={(next) => setKind(next as IntakeKind)}
          >
            <SelectTrigger id={kindId} data-testid="add-source-kind">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {items.map((item) => (
                <SelectItem key={item.value} value={item.value}>
                  {item.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        {kind === "strike-api" ? (
          <StrikeKeyForm
            key={`strike-api-${resetKey}`}
            onDone={() => handleOpenChange(false)}
          />
        ) : null}
        {kind === "strike-csv" ? (
          <StrikeCsvForm
            key={`strike-csv-${resetKey}`}
            onDone={() => handleOpenChange(false)}
          />
        ) : null}
        {kind === "wallet" ? (
          <WalletDescriptorForm
            key={`wallet-${resetKey}`}
            onDone={() => handleOpenChange(false)}
          />
        ) : null}
      </DialogContent>
    </Dialog>
  );
};
