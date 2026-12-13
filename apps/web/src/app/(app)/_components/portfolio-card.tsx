"use client";

import {
  buildPortfolioRangeView,
  type RangeValue,
  type Realisation,
} from "@zk-sats/core";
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
  cn,
  type DerivedPortfolioSnapshot,
  formatBtc,
  formatFiat,
  formatList,
  formatSats,
  formatSignedDelta,
} from "@/lib";
import { FreshnessLine } from "./freshness-line";
import { PortfolioValueChart } from "./portfolio-value-chart";

type PortfolioCardProps = {
  snapshot: DerivedPortfolioSnapshot;
  range: RangeValue;
};

const hasEstimatedBasis = (snapshot: DerivedPortfolioSnapshot): boolean =>
  snapshot.coverage.estimatedSats > 0 ||
  snapshot.coverage.estimatedBasisMinor > 0;

const showsCoverage = (snapshot: DerivedPortfolioSnapshot): boolean =>
  hasEstimatedBasis(snapshot) || snapshot.coverage.unknownSats > 0;

const realisedTotal = (rows: readonly Realisation[]): number | null =>
  rows.reduce<number | null>(
    (total, row) =>
      total === null || row.gainMinor === null ? null : total + row.gainMinor,
    rows.length === 0 ? null : 0,
  );

const realisedCurrencies = (rows: readonly Realisation[]): string[] =>
  [...new Set(rows.flatMap((row) => row.currenciesPresent))].sort();

type RealisedReading =
  | { kind: "absent" }
  | { kind: "withheld"; currencies: string[] }
  | { kind: "gain"; gainMinor: number; currency: string }
  | {
      kind: "cost";
      basisMinor: number;
      unbackedSats: number;
      currency: string;
    };

const realisedReading = (
  snapshot: DerivedPortfolioSnapshot,
): RealisedReading => {
  const rowCurrencies = [
    ...new Set(snapshot.realised.map((row) => row.currency)),
  ];
  const readingCurrency =
    rowCurrencies.length === 1
      ? (rowCurrencies[0] as string)
      : snapshot.currency;
  const rows = snapshot.realised.filter(
    (row) => row.currency === readingCurrency,
  );
  const withProceeds = rows.filter((row) => row.proceedsMinor !== null);

  if (withProceeds.length > 0) {
    const gainMinor = realisedTotal(withProceeds);

    return gainMinor === null
      ? { kind: "withheld", currencies: realisedCurrencies(withProceeds) }
      : { kind: "gain", gainMinor, currency: readingCurrency };
  }

  const costRows = rows.filter((row) => row.currenciesPresent.length > 0);

  if (costRows.length === 0) {
    return { kind: "absent" };
  }

  const currencies = realisedCurrencies(costRows);

  if (currencies.some((currency) => currency !== readingCurrency)) {
    return { kind: "withheld", currencies };
  }

  return {
    kind: "cost",
    basisMinor: costRows.reduce((total, row) => total + row.basisMinor, 0),
    unbackedSats: costRows.reduce((total, row) => total + row.unbackedSats, 0),
    currency: readingCurrency,
  };
};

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
  range,
}: Readonly<PortfolioCardProps>) => {
  const t = useTranslations("Portfolio");
  const locale = useLocale();
  const currency = snapshot.currency;
  const reference = snapshot.reference;
  const head = snapshot.points.at(-1);
  const valueMinor = head?.valueMinor ?? null;
  const gain = snapshot.gain;
  const isGainPositive = (gain?.gainMinor ?? 0) >= 0;
  const realised = realisedReading(snapshot);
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
            {snapshot.costBasisMinor === null ? null : (
              <>
                <span
                  data-testid="portfolio-cost-basis-known"
                  className="text-sm text-muted-foreground tabular-nums"
                >
                  {t("costBasisKnown", {
                    amount: formatFiat(
                      snapshot.coverage.knownBasisMinor,
                      currency,
                      locale,
                      { scale: "minor" },
                    ),
                  })}
                </span>
                <span
                  data-testid="portfolio-cost-basis-estimated"
                  className="text-sm text-muted-foreground tabular-nums"
                >
                  {t("costBasisEstimated", {
                    amount: formatFiat(
                      snapshot.coverage.estimatedBasisMinor,
                      currency,
                      locale,
                      { scale: "minor" },
                    ),
                  })}
                </span>
                <span
                  data-testid="portfolio-display-valuation"
                  className="text-xs text-muted-foreground"
                >
                  {t("displayValuation")}
                </span>
              </>
            )}
          </div>
        </div>

        {reference === null ? null : (
          <FreshnessLine
            testId="portfolio-freshness"
            timestamp={reference.timestamp}
            ageMs={reference.ageMs}
            label={(time, age) => t("freshness", { time, age })}
          />
        )}

        {showsCoverage(snapshot) ? (
          <div
            data-testid="portfolio-coverage"
            className="flex flex-col gap-1 text-sm text-muted-foreground tabular-nums"
          >
            {hasEstimatedBasis(snapshot) ? (
              <>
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
                <span
                  data-testid="portfolio-estimated-by-source"
                  className="flex flex-col gap-1"
                >
                  {snapshot.estimatedBySource.map((entry) => (
                    <span key={entry.sourceId ?? "unknown"}>
                      {t("coverageEstimatedBySource", {
                        label: entry.label ?? t("breakdownUnknownSource"),
                        basis: formatFiat(entry.basisMinor, currency, locale, {
                          scale: "minor",
                        }),
                        sats: formatSats(entry.sats, locale),
                      })}
                    </span>
                  ))}
                </span>
              </>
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

        <div className="grid gap-4 sm:grid-cols-3">
          <div className="flex flex-col gap-1 rounded-lg bg-muted/50 p-3">
            <span className="text-sm text-muted-foreground">
              {t("gainTitle")}
            </span>
            {gain === null ? (
              gainUnavailable
            ) : (
              <>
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
                    {formatSignedDelta(gain.percent, locale, {
                      unit: "percent",
                    })}
                  </span>
                </span>
                <span
                  data-testid="portfolio-gain-btc"
                  className="text-sm text-muted-foreground tabular-nums"
                >
                  {t("gainBtcComponent", {
                    amount: formatSignedDelta(gain.btcComponentMinor, locale, {
                      unit: "fiat",
                      currency,
                      scale: "minor",
                    }),
                  })}
                </span>
                <span
                  data-testid="portfolio-gain-fx"
                  className="text-sm text-muted-foreground tabular-nums"
                >
                  {t("gainFxImpact", {
                    amount: formatSignedDelta(gain.fxImpactMinor, locale, {
                      unit: "fiat",
                      currency,
                      scale: "minor",
                    }),
                  })}
                </span>
              </>
            )}
          </div>

          <div className="flex flex-col gap-1 rounded-lg bg-muted/50 p-3">
            <span className="text-sm text-muted-foreground">
              {t("realisedTitle")}
            </span>
            {realised.kind === "absent" ? (
              <span
                data-testid="portfolio-realised-absent"
                className="text-sm text-muted-foreground"
              >
                {t("notComputed")}
              </span>
            ) : realised.kind === "withheld" ? (
              <span
                data-testid="portfolio-realised-absent"
                className="text-sm text-muted-foreground"
              >
                {t("realisedWithheld", {
                  currencies: formatList(realised.currencies, locale),
                })}
              </span>
            ) : realised.kind === "cost" ? (
              <div className="flex flex-col gap-1">
                <span
                  data-testid="portfolio-realised-cost"
                  className="text-sm text-muted-foreground tabular-nums"
                >
                  {t("realisedCost", {
                    basis: formatFiat(realised.basisMinor, currency, locale, {
                      scale: "minor",
                    }),
                  })}
                </span>
                {realised.unbackedSats > 0 ? (
                  <span
                    data-testid="portfolio-realised-unbacked"
                    className="text-xs text-muted-foreground tabular-nums"
                  >
                    {t("realisedUnbacked", {
                      sats: formatSats(realised.unbackedSats, locale),
                    })}
                  </span>
                ) : null}
              </div>
            ) : (
              <span
                data-testid="portfolio-realised"
                className={cn(
                  "flex items-center gap-2 text-lg font-medium tabular-nums",
                  realised.gainMinor >= 0
                    ? "text-emerald-600 dark:text-emerald-500"
                    : "text-destructive",
                )}
              >
                {realised.gainMinor >= 0 ? (
                  <TrendingUp className="size-4" aria-hidden="true" />
                ) : (
                  <TrendingDown className="size-4" aria-hidden="true" />
                )}
                <span>
                  {formatSignedDelta(realised.gainMinor, locale, {
                    unit: "fiat",
                    currency: realised.currency,
                    scale: "minor",
                  })}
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
