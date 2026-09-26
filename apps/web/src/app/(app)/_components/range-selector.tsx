"use client";

import { RANGE_OPTIONS, type RangeValue } from "@zk-sats/core";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui";
import { cn } from "@/lib";

type RangeSelectorProps = {
  value: RangeValue;
  onChange: (range: RangeValue) => void;
};

export const RangeSelector = ({
  value,
  onChange,
}: Readonly<RangeSelectorProps>) => {
  const t = useTranslations("Price");

  return (
    <fieldset
      aria-label={t("rangeLabel")}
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
            className={cn(
              "text-muted-foreground",
              "hover:bg-foreground/5 hover:text-foreground",
              "aria-pressed:bg-background aria-pressed:text-foreground aria-pressed:shadow-sm",
              "dark:aria-pressed:bg-foreground/15",
            )}
          >
            {t(`ranges.${option}`)}
          </Button>
        );
      })}
    </fieldset>
  );
};
