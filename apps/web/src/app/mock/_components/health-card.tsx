"use client";

import { useTranslations } from "next-intl";
import { useHealth } from "@/hooks";

export function HealthCard() {
  const t = useTranslations("Mock");
  const { data, error, isPending, refetch } = useHealth();

  if (isPending) {
    return <p data-testid="health-loading">{t("loading")}</p>;
  }

  if (error) {
    return (
      <div data-testid="health-error">
        <p>{t("fetchError")}</p>
        <button
          type="button"
          className="cursor-pointer"
          onClick={() => refetch()}
        >
          {t("retry")}
        </button>
      </div>
    );
  }

  return (
    <dl data-testid="health-card">
      <dt>{t("statusLabel")}</dt>
      <dd data-testid="health-status">{data.status}</dd>
      <dt>{t("serviceLabel")}</dt>
      <dd data-testid="health-service">{data.service}</dd>
      <dt>{t("versionLabel")}</dt>
      <dd data-testid="health-version">{data.version || t("unknown")}</dd>
      <dt>{t("timestampLabel")}</dt>
      <dd data-testid="health-timestamp">{data.timestamp}</dd>
    </dl>
  );
}
