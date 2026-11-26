"use client";

import { useLocale } from "next-intl";
import { formatAge, formatDate } from "@/lib";

const FRESHNESS_TIME_FORMAT: Intl.DateTimeFormatOptions = {
  dateStyle: "medium",
  timeStyle: "short",
};

type FreshnessLineProps = {
  testId: string;
  timestamp: number;
  ageMs: number;
  label: (time: string, age: string) => string;
};

export const FreshnessLine = ({
  testId,
  timestamp,
  ageMs,
  label,
}: Readonly<FreshnessLineProps>) => {
  const locale = useLocale();

  return (
    <span
      data-testid={testId}
      className="text-sm text-muted-foreground tabular-nums"
    >
      {label(
        formatDate(timestamp, locale, FRESHNESS_TIME_FORMAT),
        formatAge(ageMs, locale),
      )}
    </span>
  );
};
