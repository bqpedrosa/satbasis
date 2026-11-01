"use client";

import { buildPortfolioRangeView, type RangeValue } from "@zk-sats/core";
import { TrendingDown, TrendingUp } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  Skeleton,
} from "@/components/ui";
import {
  type Currency,
  cn,
  type DerivedPortfolioSnapshot,
  formatAge,
  formatBtc,
  formatDate,
  formatFiat,
  formatList,
  formatSats,
  formatSignedDelta,
} from "@/lib";
import { PortfolioValueChart } from "./portfolio-value-chart";

const FRESHNESS_TIME_FORMAT: Intl.DateTimeFormatOptions = {
  dateStyle: "medium",
  timeStyle: "short",
};

type PortfolioCardProps = {
  snapshot: DerivedPortfolioSnapshot;
  currency: Currency;
  range: RangeValue;
};

const hasEstimatedBasis = (snapshot: DerivedPortfolioSnapshot): boolean =>
  snapshot.coverage.estimatedSats > 0 ||
  snapshot.coverage.estimatedBasisMinor > 0;

const showsCoverage = (snapshot: DerivedPortfolioSnapshot): boolean =>
  hasEstimatedBasis(snapshot) || snapshot.coverage.unknownSats > 0;

export const PortfolioCardSkeleton = () => {
  const t = useTranslations("Portfolio");

  return (
    <Card data-testid="portfolio-card">
      <CardHeader>
        <CardTitle>{t("title")}</CardTitle>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        <div data-testid="portfolio-loading" className="flex flex-col gap-2">
          <Skeleton className="h-4 w-24" />
          <Skeleton className="h-9 w-48" />
        </div>
        <Skeleton className="h-64 w-full" />
      </CardContent>
    </Card>
  );
};

export const PortfolioCard = ({
  snapshot,
  currency,
  range,
}: Readonly<PortfolioCardProps>) => {
  const t = useTranslations("Portfolio");
  const locale = useLocale();
  const reference = snapshot.reference;
  const head = snapshot.points.at(-1);
  const valueMinor = head?.valueMinor ?? null;
  const gain = snapshot.gain;
  const isGainPositive = (gain?.gainMinor ?? 0) >= 0;
  const comparability = snapshot.comparability;
  const view =
    reference === null
      ? { points: [], change: null }
      : buildPortfolioRangeView(snapshot, range, reference.timestamp);
  const gainUnavailable = (
    <span
      data-testid="portfolio-gain"
      className="text-lg font-medium text-muted-foreground tabular-nums"
    >
      {t("unavailable")}
    </span>
  );

  return (
    <Card data-testid="portfolio-card">
      <CardHeader>
        <CardTitle>{t("title")}</CardTitle>
      </CardHeader>
      <CardContent className="flex flex-col gap-6">
        <div className="flex flex-wrap gap-x-10 gap-y-4">
          <div className="flex flex-col gap-1">
            <span className="text-sm text-muted-foreground">
              {t("totalValue")}
            </span>
            <span
              data-testid="portfolio-value"
              className="text-3xl font-semibold tracking-tight tabular-nums"
            >
              {valueMinor === null
                ? t("unavailable")
                : formatFiat(valueMinor, currency, locale, { scale: "minor" })}
            </span>
            <span
              data-testid="portfolio-holdings"
              className="text-sm text-muted-foreground tabular-nums"
            >
              {snapshot.sats === null
                ? t("unavailable")
                : `${formatBtc(snapshot.sats, locale)} BTC · ${formatSats(snapshot.sats, locale)} sats`}
            </span>
          </div>
          <div className="flex flex-col gap-1">
            <span className="text-sm text-muted-foreground">
              {t("costBasis")}
            </span>
            <span
              data-testid="portfolio-cost-basis"
              className="text-xl font-medium tabular-nums"
            >
              {snapshot.costBasisMinor === null
                ? t("unavailable")
                : formatFiat(snapshot.costBasisMinor, currency, locale, {
                    scale: "minor",
                  })}
            </span>
          </div>
        </div>

        {reference === null ? null : (
          <span
            data-testid="portfolio-freshness"
            className="text-sm text-muted-foreground tabular-nums"
          >
            {t("freshness", {
              time: formatDate(
                reference.timestamp,
                locale,
                FRESHNESS_TIME_FORMAT,
              ),
              age: formatAge(reference.ageMs, locale),
            })}
          </span>
        )}

        {showsCoverage(snapshot) ? (
          <div
            data-testid="portfolio-coverage"
            className="flex flex-col gap-1 text-sm text-muted-foreground tabular-nums"
          >
            {hasEstimatedBasis(snapshot) ? (
              <span>
                {t("coverageEstimated", {
                  basis: formatFiat(
                    snapshot.coverage.estimatedBasisMinor,
                    currency,
                    locale,
                    { scale: "minor" },
                  ),
                  sats: formatSats(snapshot.coverage.estimatedSats, locale),
                })}
              </span>
            ) : null}
            {snapshot.coverage.unknownSats > 0 ? (
              <span>
                {t("coverageUnknown", {
                  sats: formatSats(snapshot.coverage.unknownSats, locale),
                })}
              </span>
            ) : null}
          </div>
        ) : null}

        <div className="grid gap-4 sm:grid-cols-2">
          <div className="flex flex-col gap-1 rounded-lg bg-muted/50 p-3">
            <span className="text-sm text-muted-foreground">
              {t("gainTitle")}
            </span>
            {comparability.kind === "notComparable" ? (
              <>
                {gainUnavailable}
                <span
                  data-testid="portfolio-currency"
                  className="text-xs text-muted-foreground"
                >
                  {t("notComparable", {
                    currencies: formatList(
                      comparability.currenciesPresent,
                      locale,
                    ),
                  })}
                </span>
              </>
            ) : gain === null ? (
              gainUnavailable
            ) : (
              <span
                data-testid="portfolio-gain"
                className={cn(
                  "flex items-center gap-2 text-lg font-medium tabular-nums",
                  isGainPositive
                    ? "text-emerald-600 dark:text-emerald-500"
                    : "text-destructive",
                )}
              >
                {isGainPositive ? (
                  <TrendingUp className="size-4" aria-hidden="true" />
                ) : (
                  <TrendingDown className="size-4" aria-hidden="true" />
                )}
                <span>
                  {formatSignedDelta(gain.gainMinor, locale, {
                    unit: "fiat",
                    currency,
                    scale: "minor",
                  })}
                </span>
                <span className="text-sm">
                  {formatSignedDelta(gain.percent, locale, { unit: "percent" })}
                </span>
              </span>
            )}
          </div>

          <div className="flex flex-col gap-1 rounded-lg bg-muted/50 p-3">
            <span className="text-sm text-muted-foreground">
              {t("changeTitle")}
            </span>
            {view.change === null ? (
              <span
                data-testid="portfolio-change-empty"
                className="text-sm text-muted-foreground"
              >
                {t("insufficientData")}
              </span>
            ) : (
              <span
                data-testid="portfolio-change"
                className={cn(
                  "flex items-center gap-2 text-lg font-medium tabular-nums",
                  view.change.absolute >= 0
                    ? "text-emerald-600 dark:text-emerald-500"
                    : "text-destructive",
                )}
              >
                <span>
                  {formatSignedDelta(view.change.absolute, locale, {
                    unit: "fiat",
                    currency,
                    scale: "minor",
                  })}
                </span>
                <span className="text-sm">
                  {formatSignedDelta(view.change.percent, locale, {
                    unit: "percent",
                  })}
                </span>
              </span>
            )}
          </div>
        </div>

        <PortfolioValueChart
          points={view.points}
          currency={currency}
          range={range}
        />
      </CardContent>
    </Card>
  );
};
