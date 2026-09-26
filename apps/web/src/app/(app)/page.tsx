import { getTranslations } from "next-intl/server";
import { Suspense } from "react";
import { PageHeader } from "@/components/page-header";
import { PriceCardSkeleton } from "./_components/price-card";
import { PriceSection } from "./_components/price-section";

export default async function HomePage() {
  const t = await getTranslations("Shell");

  return (
    <div className="flex flex-col gap-6">
      <PageHeader title={t("nav.home")} />
      <Suspense fallback={<PriceCardSkeleton />}>
        <PriceSection />
      </Suspense>
    </div>
  );
}
