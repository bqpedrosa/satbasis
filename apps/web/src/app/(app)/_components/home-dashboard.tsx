"use client";

import { useAutoRefreshStrikeReconciliation } from "@/hooks";
import { usePreferences } from "@/hooks/use-preferences";
import { useRangeParam } from "@/hooks/use-range-param";
import { PortfolioSection } from "./portfolio-section";
import { PriceSection } from "./price-section";
import { RangeSelector } from "./range-selector";

export const HomeDashboard = () => {
  useAutoRefreshStrikeReconciliation();
  const [range, setRange] = useRangeParam();
  const { currency } = usePreferences();

  return (
    <div className="flex flex-col gap-6">
      <div className="flex justify-end">
        <RangeSelector value={range} onChange={setRange} />
      </div>
      <PortfolioSection currency={currency} range={range} />
      <PriceSection currency={currency} range={range} />
    </div>
  );
};
