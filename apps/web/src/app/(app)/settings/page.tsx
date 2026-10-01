import { getTranslations } from "next-intl/server";
import { PageHeader } from "@/components/page-header";
import { SettingsScreen } from "./_components/settings-screen";

export default async function SettingsPage() {
  const t = await getTranslations("Shell");
  const tSettings = await getTranslations("Settings");

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title={t("nav.settings")}
        description={tSettings("description")}
      />
      <SettingsScreen />
    </div>
  );
}
