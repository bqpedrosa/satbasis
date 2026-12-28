"use client";

import {
  buildRangeView,
  headPrice,
  type RangeValue,
  referenceTime,
  usablePrices,
} from "@satbasis/core";
import { TrendingDown, TrendingUp } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useMemo } from "react";
import {
  Button,
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  Skeleton,
} from "@/components/ui";
import { usePriceSeries } from "@/hooks";
import { useOnlineStatus } from "@/hooks/use-online-status";
import {
  type Currency,
  cn,
  formatFiat,
  formatMultiple,
  formatSignedDelta,
} from "@/lib";
import { FreshnessLine } from "./freshness-line";
import { PriceChart } from "./price-chart";

type PriceCardProps = {
  currency: Currency;
  range: RangeValue;
};

const formatChange = (
  percent: number,
  range: RangeValue,
  locale: string,
): string =>
  range === "ALL"
    ? `${formatMultiple(1 + percent, locale)}×`
    : formatSignedDelta(percent, locale, { unit: "percent" });

export const PriceCardSkeleton = () => {
  const t = useTranslations("Price");

  return (
    <Card data-testid="price-card">
      <CardHeader>
        <CardTitle>{t("title")}</CardTitle>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        <div data-testid="price-loading" className="flex flex-col gap-2">
          <Skeleton className="h-4 w-20" />
          <Skeleton className="h-9 w-44" />
        </div>
        <Skeleton className="h-64 w-full" />
      </CardContent>
    </Card>
  );
};

export const PriceCard = ({ currency, range }: Readonly<PriceCardProps>) => {
  const t = useTranslations("Price");
  const locale = useLocale();
  const isOnline = useOnlineStatus();

  const {
    data: series,
    isPending: isSeriesPending,
    isError: isSeriesError,
    refetch: refetchSeries,
  } = usePriceSeries(currency);

  const now = Date.now();
  const usable = series === undefined ? [] : usablePrices(series.points);
  const head = headPrice(usable);
  const reference = series === undefined ? null : referenceTime(series, now);
  const referenceTimestamp = reference?.timestamp ?? null;
  const view = useMemo(
    () =>
      series === undefined || referenceTimestamp === null
        ? { points: [], change: null }
        : buildRangeView(series, range, referenceTimestamp),
    [series, range, referenceTimestamp],
  );
  const isSpot =
    series !== undefined &&
    reference !== null &&
    series.spotTimestamp !== null &&
    series.spotTimestamp === reference.timestamp;
  const price = isSpot ? (head?.price ?? null) : null;

  const { points, change } = view;

  if (isSeriesPending) {
    return <PriceCardSkeleton />;
  }

  if (isSeriesError) {
    return (
      <Card data-testid="price-card">
        <CardHeader>
          <CardTitle>{t("title")}</CardTitle>
        </CardHeader>
        <CardContent className="flex flex-col items-start gap-3">
          <p data-testid="price-error" className="text-sm text-destructive">
            {isOnline ? t("error") : t("offline")}
          </p>
          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={() => void refetchSeries()}
          >
            {t("retry")}
          </Button>
        </CardContent>
      </Card>
    );
  }

  const isPositive = (change?.percent ?? 0) >= 0;
  const TrendIcon = isPositive ? TrendingUp : TrendingDown;

  return (
    <Card data-testid="price-card">
      <CardHeader>
        <CardTitle>{t("title")}</CardTitle>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        <div className="flex flex-col gap-1">
          <p
            data-testid="price-spot"
            className="text-3xl font-semibold tracking-tight tabular-nums"
          >
            {price === null
              ? t("unavailable")
              : formatFiat(price, currency, locale, { scale: "major" })}
          </p>
          {price === null || reference === null ? null : (
            <FreshnessLine
              testId="price-freshness"
              timestamp={reference.timestamp}
              ageMs={reference.ageMs}
              label={(time, age) => t("freshness", { time, age })}
            />
          )}
        </div>
        <div className="flex flex-col gap-1">
          <p className="text-sm text-muted-foreground">{t("change")}</p>
          {change === null ? (
            <p data-testid="price-change-empty" className="text-sm">
              {t("insufficientData")}
            </p>
          ) : (
            <p
              data-testid="price-change"
              className={cn(
                "flex items-center gap-2 text-sm font-medium tabular-nums",
                isPositive
                  ? "text-emerald-600 dark:text-emerald-500"
                  : "text-destructive",
              )}
            >
              <TrendIcon className="size-4" aria-hidden="true" />
              <span>{formatChange(change.percent, range, locale)}</span>
            </p>
          )}
        </div>
        <PriceChart points={points} currency={currency} range={range} />
      </CardContent>
    </Card>
  );
};
