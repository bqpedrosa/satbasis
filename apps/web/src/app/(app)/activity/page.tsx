import { getTranslations } from "next-intl/server";
import { Suspense } from "react";
import { PageHeader } from "@/components/page-header";
import { ActivityScreen } from "./_components/activity-screen";
import { LedgerTableSkeleton } from "./_components/ledger-table-skeleton";

export default async function ActivityPage() {
  const t = await getTranslations("Shell");

  return (
    <div className="flex flex-col gap-6">
      <PageHeader title={t("nav.activity")} />
      <Suspense fallback={<LedgerTableSkeleton />}>
        <ActivityScreen />
      </Suspense>
    </div>
  );
}
