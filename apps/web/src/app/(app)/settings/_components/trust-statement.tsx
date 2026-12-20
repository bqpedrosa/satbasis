"use client";

import { useTranslations } from "next-intl";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui";

export const TrustStatement = () => {
  const t = useTranslations("Settings.trust");

  return (
    <Card data-testid="settings-trust">
      <CardHeader>
        <CardTitle>{t("title")}</CardTitle>
        <CardDescription>{t("description")}</CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        <p data-testid="settings-trust-instance" className="text-sm">
          {t("instance")}
        </p>
        <p
          data-testid="settings-trust-shared"
          className="text-xs text-muted-foreground"
        >
          {t("shared")}
        </p>
        <p
          data-testid="settings-trust-storage"
          className="text-sm text-muted-foreground"
        >
          {t("storage")}
        </p>
        <p
          data-testid="settings-trust-eviction"
          className="text-xs text-muted-foreground"
        >
          {t("eviction")}
        </p>
      </CardContent>
    </Card>
  );
};
