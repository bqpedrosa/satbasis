import { getTranslations } from "next-intl/server";
import { PageHeader } from "@/components/page-header";

export default async function SettingsPage() {
  const t = await getTranslations("Shell");

  return <PageHeader title={t("nav.settings")} />;
}
