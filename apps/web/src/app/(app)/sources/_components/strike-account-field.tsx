"use client";

import type { Source } from "@zk-sats/core";
import { useTranslations } from "next-intl";
import { useId } from "react";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { NEW_ACCOUNT_ID } from "../_lib/sources";

type StrikeAccountFieldProps = {
  accounts: readonly Source[];
  selectedId: string;
  onChange: (value: string) => void;
};

export const StrikeAccountField = ({
  accounts,
  selectedId,
  onChange,
}: Readonly<StrikeAccountFieldProps>) => {
  const t = useTranslations("Sources");
  const accountId = useId();

  if (accounts.length === 0) {
    return null;
  }

  const items = [
    ...accounts.map((account) => ({
      value: account.id,
      label: account.label,
    })),
    { value: NEW_ACCOUNT_ID, label: t("account.new") },
  ];

  return (
    <div className="flex flex-col gap-2">
      <Label htmlFor={accountId}>{t("account.field")}</Label>
      <Select
        items={items}
        value={selectedId}
        onValueChange={(next) => onChange(next ?? NEW_ACCOUNT_ID)}
      >
        <SelectTrigger id={accountId} data-testid="strike-account-select">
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
      {selectedId === NEW_ACCOUNT_ID ? null : (
        <p className="text-xs text-muted-foreground">
          {t("account.existingHint")}
        </p>
      )}
    </div>
  );
};
