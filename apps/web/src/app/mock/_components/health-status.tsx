"use client";

import { useTranslations } from "next-intl";
import { useEffect, useState } from "react";

type HealthEnvelope =
  | { success: true; data: { status: string } }
  | { success: false; error: { code: string; message: string } };

export function HealthStatus() {
  const t = useTranslations("Mock");
  const [status, setStatus] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let active = true;

    const loadHealthStatus = async () => {
      const response = await fetch("/api/v1/health");

      if (!response.ok) {
        throw new Error(`Health request failed with status ${response.status}`);
      }

      const payload = (await response.json()) as HealthEnvelope;

      if (!payload.success) {
        throw new Error(payload.error.message);
      }

      if (active) {
        setStatus(payload.data.status);
      }
    };

    void loadHealthStatus().catch((error: unknown) => {
      console.error("[mock] failed to load health status", error);

      if (active) {
        setFailed(true);
      }
    });

    return () => {
      active = false;
    };
  }, []);

  if (failed) {
    return <p data-testid="health-status">{t("loadError")}</p>;
  }

  return <p data-testid="health-status">{status ?? t("loading")}</p>;
}
