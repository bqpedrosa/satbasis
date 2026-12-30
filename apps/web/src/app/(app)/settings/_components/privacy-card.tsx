"use client";

import { useTranslations } from "next-intl";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui";

export const PrivacyCard = () => {
  const t = useTranslations("Settings.privacy");

  return (
    <Card data-testid="settings-privacy">
      <CardHeader>
        <CardTitle>{t("title")}</CardTitle>
        <CardDescription>{t("description")}</CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        <p data-testid="settings-privacy-statement" className="text-sm">
          {t("statement")}
        </p>
        <p
          data-testid="settings-privacy-legal"
          className="text-xs text-muted-foreground"
        >
          {t("legal")}
        </p>
      </CardContent>
    </Card>
  );
};
