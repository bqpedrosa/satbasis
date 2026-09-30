import { getTranslations } from "next-intl/server";
import { Suspense } from "react";
import { PageHeader } from "@/components/page-header";
import { SourceListSkeleton } from "./_components/source-list-skeleton";
import { SourcesScreen } from "./_components/sources-screen";

export default async function SourcesPage() {
  const t = await getTranslations("Shell");

  return (
    <div className="flex flex-col gap-6">
      <PageHeader title={t("nav.sources")} />
      <Suspense fallback={<SourceListSkeleton />}>
        <SourcesScreen />
      </Suspense>
    </div>
  );
}
