"use client";

import type { Source } from "@satbasis/core";
import { useTranslations } from "next-intl";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue as SourceSelectValue,
} from "@/components/ui/select";

const ALL_VALUE = "all";

type LedgerSourceFilterProps = {
  value: string | null;
  sources: readonly Source[] | null;
  onChange: (value: string | null) => void;
};

export const LedgerSourceFilter = ({
  value,
  sources,
  onChange,
}: Readonly<LedgerSourceFilterProps>) => {
  const t = useTranslations("Activity");
  const items = [
    { value: ALL_VALUE, label: t("filter.allSources") },
    ...(sources ?? []).map((source) => ({
      value: source.id,
      label: source.label,
    })),
  ];
  const options = items.map((item) => (
    <SelectItem key={item.value} value={item.value}>
      {item.label}
    </SelectItem>
  ));

  const handleChange = (next: string | null) =>
    onChange(next === ALL_VALUE || next === null ? null : next);

  return (
    <Select
      items={items}
      value={value ?? ALL_VALUE}
      onValueChange={handleChange}
    >
      <SelectTrigger
        size="sm"
        aria-label={t("filter.sourceLabel")}
        data-testid="activity-source-filter"
      >
        <SourceSelectValue />
      </SelectTrigger>
      <SelectContent>{options}</SelectContent>
    </Select>
  );
};
