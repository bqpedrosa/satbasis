import { getTranslations } from "next-intl/server";
import { HealthCard } from "./_components/health-card";

export default async function MockPage() {
  const t = await getTranslations("Mock");

  return (
    <main>
      <h1 data-testid="mock-title">{t("title")}</h1>
      <p>{t("description")}</p>
      <HealthCard />
    </main>
  );
}
