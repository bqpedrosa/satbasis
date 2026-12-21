"use client";

import { useAutoRefreshStrikeReconciliation } from "@/hooks";
import { useIsMobile } from "@/hooks/use-mobile";
import { usePreferences } from "@/hooks/use-preferences";
import { useRangeParam } from "@/hooks/use-range-param";
import { HomeMobileTabs } from "./home-mobile-tabs";
import { PortfolioSection } from "./portfolio-section";
import { PriceSection } from "./price-section";
import { RangeSelector } from "./range-selector";

export const HomeDashboard = () => {
  useAutoRefreshStrikeReconciliation();
  const [range, setRange] = useRangeParam();
  const { currency } = usePreferences();
  const isMobile = useIsMobile();

  return (
    <div className="flex flex-col gap-6">
      <div className="flex justify-end">
        <RangeSelector value={range} onChange={setRange} />
      </div>
      {isMobile ? (
        <HomeMobileTabs
          portfolio={
            <PortfolioSection
              currency={currency}
              range={range}
              mobile={isMobile}
            />
          }
          price={<PriceSection currency={currency} range={range} />}
        />
      ) : (
        <>
          <PortfolioSection
            currency={currency}
            range={range}
            mobile={isMobile}
          />
          <PriceSection currency={currency} range={range} />
        </>
      )}
    </div>
  );
};
