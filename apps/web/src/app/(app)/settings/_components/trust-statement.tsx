"use client";

import { useTranslations } from "next-intl";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui";

type TrustModeProps = {
  testId: string;
  title: string;
  body: string;
};

const TrustMode = ({ testId, title, body }: Readonly<TrustModeProps>) => (
  <div
    data-testid={testId}
    className="flex flex-col gap-1 rounded-lg border bg-muted/30 p-3"
  >
    <span className="text-sm font-medium">{title}</span>
    <span className="text-sm text-muted-foreground">{body}</span>
  </div>
);

export const TrustStatement = () => {
  const t = useTranslations("Settings.trust");

  return (
    <Card data-testid="settings-trust">
      <CardHeader>
        <CardTitle>{t("title")}</CardTitle>
        <CardDescription>{t("description")}</CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        <div className="grid gap-3 sm:grid-cols-2">
          <TrustMode
            testId="settings-trust-self-hosted"
            title={t("selfHosted.title")}
            body={t("selfHosted.body")}
          />
          <TrustMode
            testId="settings-trust-hosted"
            title={t("hosted.title")}
            body={t("hosted.body")}
          />
        </div>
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
