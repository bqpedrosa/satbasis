"use client";

import { useTranslations } from "next-intl";
import { Button } from "@/components/ui";

type LedgerBasisFilterProps = {
  value: "noRecordedBasis" | null;
  onChange: (value: "noRecordedBasis" | null) => void;
};

export const LedgerBasisFilter = ({
  value,
  onChange,
}: Readonly<LedgerBasisFilterProps>) => {
  const t = useTranslations("Activity");
  const selected = value !== null;

  const handleToggle = () => onChange(selected ? null : "noRecordedBasis");

  return (
    <Button
      type="button"
      size="sm"
      variant={selected ? "default" : "outline"}
      aria-pressed={selected}
      data-testid="activity-basis-filter"
      onClick={handleToggle}
    >
      {t("filter.noRecordedBasis")}
    </Button>
  );
};
