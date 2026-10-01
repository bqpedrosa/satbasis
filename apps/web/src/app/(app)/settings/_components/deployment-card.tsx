"use client";

import { useTranslations } from "next-intl";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui";
import { env } from "@/lib";

type DeploymentRowProps = {
  label: string;
  value: string;
  mono?: boolean;
};

const DeploymentRow = ({
  label,
  value,
  mono = false,
}: Readonly<DeploymentRowProps>) => (
  <div className="flex flex-col gap-1">
    <span className="text-xs text-muted-foreground">{label}</span>
    <span className={mono ? "font-mono text-sm break-all" : "text-sm"}>
      {value}
    </span>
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
        <DeploymentRow
          label={t("relay")}
          value={env.NEXT_PUBLIC_API_URL}
          mono
        />
        <DeploymentRow label={t("priceProvider")} value={t("managedByRelay")} />
        <DeploymentRow label={t("nodeEndpoint")} value={t("managedByRelay")} />
        <p className="text-xs text-muted-foreground">{t("note")}</p>
      </CardContent>
    </Card>
  );
};
