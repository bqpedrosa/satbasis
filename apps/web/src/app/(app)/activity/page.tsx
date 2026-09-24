import { getTranslations } from "next-intl/server";
import { PageHeader } from "@/components/page-header";

export default async function ActivityPage() {
  const t = await getTranslations("Shell");

  return <PageHeader title={t("nav.activity")} />;
}
