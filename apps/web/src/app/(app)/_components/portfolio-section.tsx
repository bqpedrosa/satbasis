"use client";

import type { RangeValue } from "@satbasis/core";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { ScreenErrorCard } from "@/components/screen-error-card";
import {
  buttonVariants,
  Card,
  CardContent,
  CardHeader,
  CardTitle,
} from "@/components/ui";
import { usePortfolio, useSources } from "@/hooks";
import { useOnlineStatus } from "@/hooks/use-online-status";
import { type Currency, cn } from "@/lib";
import { useBackupWarnings } from "../_lib/use-backup-warnings";
import { PortfolioBreakdown } from "./portfolio-breakdown";
import { PortfolioCard, PortfolioCardSkeleton } from "./portfolio-card";
import { PortfolioWarnings } from "./portfolio-warnings";

type PortfolioSectionProps = {
  currency: Currency;
  range: RangeValue;
  mobile?: boolean;
};

export const PortfolioSection = ({
  currency,
  range,
  mobile = false,
}: Readonly<PortfolioSectionProps>) => {
  const t = useTranslations("Portfolio");
  const isOnline = useOnlineStatus();
  const { data, isEmpty, isPending, isError, refetch } = usePortfolio(currency);
  const backupWarnings = useBackupWarnings();
  const sources = useSources();

  if (isEmpty) {
    return (
      <Card data-testid="portfolio-empty">
        <CardHeader>
          <CardTitle>{t("emptyTitle")}</CardTitle>
        </CardHeader>
        <CardContent className="flex flex-col items-start gap-3">
          <p className="text-sm text-muted-foreground">
            {t("emptyDescription")}
          </p>
          <Link href="/sources" className={buttonVariants({ size: "sm" })}>
            {t("addSource")}
          </Link>
        </CardContent>
      </Card>
    );
  }

  if (isPending) {
    return <PortfolioCardSkeleton />;
  }

  if (isError || data === undefined) {
    return (
      <ScreenErrorCard
        testId="portfolio-error-card"
        errorTestId="portfolio-error"
        title={t("title")}
        message={isOnline ? t("error") : t("offline")}
        retryLabel={t("retry")}
        onRetry={refetch}
      />
    );
  }

  const warnings = [...data.warnings, ...backupWarnings];

  return (
    <div className="flex flex-col gap-6">
      <PortfolioCard snapshot={data} range={range} mobile={mobile} />
      <div
        data-testid="portfolio-secondary-grid"
        className={cn("grid gap-6", warnings.length > 0 && "lg:grid-cols-2")}
      >
        <PortfolioBreakdown snapshot={data} mobile={mobile} />
        <PortfolioWarnings
          warnings={warnings}
          sources={sources.data ?? []}
          mobile={mobile}
        />
      </div>
    </div>
  );
};
