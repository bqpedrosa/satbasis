"use client";

import { useTranslations } from "next-intl";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui";

type DeploymentRowProps = {
  label: string;
  value: string;
};

const DeploymentRow = ({ label, value }: Readonly<DeploymentRowProps>) => (
  <div className="flex flex-col gap-1">
    <span className="text-xs text-muted-foreground">{label}</span>
    <span className="text-sm break-all">{value}</span>
  </div>
);

export const DeploymentCard = () => {
  const t = useTranslations("Settings.deployment");

  return (
    <Card data-testid="settings-deployment">
      <CardHeader>
        <CardTitle>{t("title")}</CardTitle>
        <CardDescription>{t("description")}</CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        <DeploymentRow label={t("relay")} value={t("relayValue")} />
        <DeploymentRow label={t("nodeEndpoint")} value={t("nodeValue")} />
        <DeploymentRow
          label={t("priceProvider")}
          value={t("priceProviderValue")}
        />
        <DeploymentRow label={t("fxProvider")} value={t("fxProviderValue")} />
        <p className="text-xs text-muted-foreground">{t("note")}</p>
      </CardContent>
    </Card>
  );
};
