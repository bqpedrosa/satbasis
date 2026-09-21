import { getTranslations } from "next-intl/server";
import { HealthStatus } from "./_components/health-status";

export default async function MockPage() {
  const t = await getTranslations("Mock");

  return (
    <main>
      <h1 data-testid="mock-title">{t("title")}</h1>
      <p>{t("description")}</p>
      <HealthStatus />
    </main>
  );
}
