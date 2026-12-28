"use client";

import { RANGE_OPTIONS, type RangeValue } from "@satbasis/core";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui";
import { segmentedItemClass } from "./segmented-item-class";

type RangeSelectorProps = {
  value: RangeValue;
  onChange: (range: RangeValue) => void;
};

export const RangeSelector = ({
  value,
  onChange,
}: Readonly<RangeSelectorProps>) => {
  const t = useTranslations("Range");

  return (
    <fieldset
      aria-label={t("label")}
      className="flex min-w-0 items-center gap-0.5 rounded-lg bg-muted p-0.5"
    >
      {RANGE_OPTIONS.map((option) => {
        const isActive = option === value;
        const handleSelect = () => onChange(option);

        return (
          <Button
            key={option}
            type="button"
            size="xs"
            variant="ghost"
            aria-pressed={isActive}
            onClick={handleSelect}
            className={segmentedItemClass}
          >
            {t(`options.${option}`)}
          </Button>
        );
      })}
    </fieldset>
  );
};
