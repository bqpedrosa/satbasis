"use client";

import { useRangeParam } from "@/hooks/use-range-param";
import { DEFAULT_CURRENCY } from "@/lib";
import { PortfolioSection } from "./portfolio-section";
import { PriceSection } from "./price-section";
import { RangeSelector } from "./range-selector";

export const HomeDashboard = () => {
  const [range, setRange] = useRangeParam();

  return (
    <div className="flex flex-col gap-6">
      <div className="flex justify-end">
        <RangeSelector value={range} onChange={setRange} />
      </div>
      <PortfolioSection currency={DEFAULT_CURRENCY} range={range} />
      <PriceSection currency={DEFAULT_CURRENCY} range={range} />
    </div>
  );
};
