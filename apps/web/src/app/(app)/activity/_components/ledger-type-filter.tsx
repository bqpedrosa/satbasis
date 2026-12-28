"use client";

import { LEDGER_EVENT_TYPES, type LedgerEventType } from "@satbasis/core";
import { useTranslations } from "next-intl";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

const ALL_VALUE = "all";

type LedgerTypeFilterProps = {
  value: LedgerEventType | null;
  onChange: (value: LedgerEventType | null) => void;
};

export const LedgerTypeFilter = ({
  value,
  onChange,
}: Readonly<LedgerTypeFilterProps>) => {
  const t = useTranslations("Activity");

  const items = [
    { value: ALL_VALUE, label: t("filter.all") },
    ...LEDGER_EVENT_TYPES.map((type) => ({
      value: type,
      label: t(`types.${type}`),
    })),
  ];

  return (
    <Select
      items={items}
      value={value ?? ALL_VALUE}
      onValueChange={(next) =>
        onChange(next === ALL_VALUE ? null : (next as LedgerEventType))
      }
    >
      <SelectTrigger
        size="sm"
        aria-label={t("filter.label")}
        data-testid="activity-type-filter"
      >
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
  );
};
