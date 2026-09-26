"use client";

import { useRangeParam } from "@/hooks/use-range-param";
import { DEFAULT_CURRENCY } from "@/lib";
import { PriceCard } from "./price-card";

export const PriceSection = () => {
  const [range, setRange] = useRangeParam();

  return (
    <PriceCard
      currency={DEFAULT_CURRENCY}
      range={range}
      onRangeChange={setRange}
    />
  );
};
