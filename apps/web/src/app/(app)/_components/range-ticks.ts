import type { RangeValue } from "@satbasis/core";

export const RANGE_TICK_OPTIONS: Record<
  RangeValue,
  Intl.DateTimeFormatOptions
> = {
  "1D": { hour: "2-digit", minute: "2-digit" },
  "1W": { weekday: "short", hour: "2-digit" },
  "1M": { month: "short", day: "numeric" },
  "1Y": { month: "short", year: "2-digit" },
  ALL: { month: "short", year: "2-digit" },
};
