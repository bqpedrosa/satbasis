"use client";

import { buildRangeView, type RangeValue } from "@zk-sats/core";
import { TrendingDown, TrendingUp } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import {
  Button,
  Card,
  CardAction,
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
import { PriceChart } from "./price-chart";
import { RangeSelector } from "./range-selector";

type PriceCardProps = {
  currency: Currency;
  range: RangeValue;
  onRangeChange: (range: RangeValue) => void;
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

export const PriceCard = ({
  currency,
  range,
  onRangeChange,
}: Readonly<PriceCardProps>) => {
  const t = useTranslations("Price");
  const locale = useLocale();
  const isOnline = useOnlineStatus();

  const {
    data: series,
    isPending: isSeriesPending,
    isError: isSeriesError,
    refetch: refetchSeries,
  } = usePriceSeries(currency);

  const seriesHeadPoint = series?.points.at(-1);
  const price = seriesHeadPoint?.price ?? null;

  const { points, change } = series
    ? buildRangeView(series, range, seriesHeadPoint?.timestamp ?? Date.now())
    : { points: [], change: null };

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
        <CardAction>
          <RangeSelector value={range} onChange={onRangeChange} />
        </CardAction>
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
