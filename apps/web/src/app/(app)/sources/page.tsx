import { getTranslations } from "next-intl/server";
import { PageHeader } from "@/components/page-header";

export default async function SourcesPage() {
  const t = await getTranslations("Shell");

  return <PageHeader title={t("nav.sources")} />;
}
