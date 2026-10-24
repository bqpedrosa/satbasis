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
import { CoinbaseCsvForm } from "./coinbase-csv-form";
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
  const intakeId = useId();
  const [intake, setIntake] = useState<IntakeKind>("strikeKey");
  const [resetKey, setResetKey] = useState(0);

  const items = INTAKE_KINDS.map((value) => ({
    value,
    label: t(`intakes.${value}.label`),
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
          <Label htmlFor={intakeId}>{t("intakeField")}</Label>
          <Select
            items={items}
            value={intake}
            onValueChange={(next) => setIntake(next as IntakeKind)}
          >
            <SelectTrigger id={intakeId} data-testid="add-source-intake">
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
          <p
            data-testid="add-source-intake-description"
            className="text-xs text-muted-foreground"
          >
            {t(`intakes.${intake}.description`)}
          </p>
        </div>
        {intake === "strikeKey" ? (
          <StrikeKeyForm
            key={`strike-key-${resetKey}`}
            onDone={() => handleOpenChange(false)}
          />
        ) : null}
        {intake === "strikeCsv" ? (
          <StrikeCsvForm
            key={`strike-csv-${resetKey}`}
            onDone={() => handleOpenChange(false)}
          />
        ) : null}
        {intake === "coinbaseCsv" ? (
          <CoinbaseCsvForm
            key={`coinbase-csv-${resetKey}`}
            onDone={() => handleOpenChange(false)}
          />
        ) : null}
        {intake === "wallet" ? (
          <WalletDescriptorForm
            key={`wallet-${resetKey}`}
            onDone={() => handleOpenChange(false)}
          />
        ) : null}
      </DialogContent>
    </Dialog>
  );
};
