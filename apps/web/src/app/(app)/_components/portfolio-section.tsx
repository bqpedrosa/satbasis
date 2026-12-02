"use client";

import type { RangeValue } from "@zk-sats/core";
import Link from "next/link";
import { useTranslations } from "next-intl";
import {
  Button,
  buttonVariants,
  Card,
  CardContent,
  CardHeader,
  CardTitle,
} from "@/components/ui";
import { usePortfolio, useSources } from "@/hooks";
import { useOnlineStatus } from "@/hooks/use-online-status";
import type { Currency } from "@/lib";
import { useBackupWarnings } from "../_lib/use-backup-warnings";
import { PortfolioBreakdown } from "./portfolio-breakdown";
import { PortfolioCard, PortfolioCardSkeleton } from "./portfolio-card";
import { PortfolioWarnings } from "./portfolio-warnings";

type PortfolioSectionProps = {
  currency: Currency;
  range: RangeValue;
};

export const PortfolioSection = ({
  currency,
  range,
}: Readonly<PortfolioSectionProps>) => {
  const t = useTranslations("Portfolio");
  const isOnline = useOnlineStatus();
  const { data, valuation, isEmpty, isPending, isError, refetch } =
    usePortfolio(currency);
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
      <Card data-testid="portfolio-error-card">
        <CardHeader>
          <CardTitle>{t("title")}</CardTitle>
        </CardHeader>
        <CardContent className="flex flex-col items-start gap-3">
          <p data-testid="portfolio-error" className="text-sm text-destructive">
            {isOnline ? t("error") : t("offline")}
          </p>
          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={() => void refetch()}
          >
            {t("retry")}
          </Button>
        </CardContent>
      </Card>
    );
  }

  const warnings = [...data.warnings, ...backupWarnings];
  const recordsAnotherCurrency =
    valuation?.kind === "ledger" && valuation.currency !== currency;

  return (
    <div className="flex flex-col gap-6">
      {recordsAnotherCurrency ? (
        <p
          data-testid="portfolio-currency-caption"
          className="text-sm text-muted-foreground"
        >
          {t.rich("currencyCaption", {
            currency: valuation.currency,
            settings: (chunks) => (
              <Link href="/settings" className="underline">
                {chunks}
              </Link>
            ),
          })}
        </p>
      ) : null}
      <PortfolioCard snapshot={data} range={range} />
      <div className="grid gap-6 lg:grid-cols-2">
        <PortfolioBreakdown snapshot={data} />
        <PortfolioWarnings warnings={warnings} sources={sources.data ?? []} />
      </div>
    </div>
  );
};
