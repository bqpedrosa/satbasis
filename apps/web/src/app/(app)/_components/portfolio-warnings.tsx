"use client";

import type { PortfolioWarning, PortfolioWarningKind } from "@zk-sats/core";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui";

const WARNING_TARGETS: Record<PortfolioWarningKind, string> = {
  unknownBasis: "/activity",
  pendingOutflow: "/activity",
  backupAge: "/settings",
  syncError: "/sources",
  underivedSpend: "/activity",
};

type PortfolioWarningsProps = {
  warnings: readonly PortfolioWarning[];
};

export const PortfolioWarnings = ({
  warnings,
}: Readonly<PortfolioWarningsProps>) => {
  const t = useTranslations("Portfolio");

  if (warnings.length === 0) {
    return null;
  }

  return (
    <Card data-testid="portfolio-warnings">
      <CardHeader>
        <CardTitle>{t("warningsTitle")}</CardTitle>
      </CardHeader>
      <CardContent>
        <ul className="flex flex-col gap-2">
          {warnings.map((warning) => (
            <li key={warning.id}>
              <Link
                href={WARNING_TARGETS[warning.kind]}
                className="text-sm text-primary underline-offset-4 hover:underline"
              >
                {t(
                  warning.kind === "backupAge" && warning.count === null
                    ? "warnings.backupAgeNever"
                    : `warnings.${warning.kind}`,
                  {
                    count: warning.count ?? 0,
                    label: warning.label ?? "",
                  },
                )}
              </Link>
            </li>
          ))}
        </ul>
      </CardContent>
    </Card>
  );
};
