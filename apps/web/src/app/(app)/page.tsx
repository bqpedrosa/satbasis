import { getTranslations } from "next-intl/server";
import { Suspense } from "react";
import { PageHeader } from "@/components/page-header";
import { HomeDashboard } from "./_components/home-dashboard";
import { PortfolioCardSkeleton } from "./_components/portfolio-card";
import { PriceCardSkeleton } from "./_components/price-card";

export default async function HomePage() {
  const t = await getTranslations("Shell");

  return (
    <div className="flex flex-col gap-6">
      <PageHeader title={t("nav.home")} />
      <Suspense
        fallback={
          <div className="flex flex-col gap-6">
            <PortfolioCardSkeleton />
            <PriceCardSkeleton />
          </div>
        }
      >
        <HomeDashboard />
      </Suspense>
    </div>
  );
}
