"use client";

import {
  buildPortfolioRangeView,
  type RangeValue,
  type Realisation,
} from "@zk-sats/core";
import { Info, TrendingDown, TrendingUp } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useMemo, useState } from "react";
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  Skeleton,
} from "@/components/ui";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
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

const showsCoverage = (snapshot: DerivedPortfolioSnapshot): boolean =>
  snapshot.coverage.unknownSats > 0;

type BasisSplitLineProps = {
  testId: string;
  infoTestId: string;
  text: string;
  infoLabel: string;
  definition: string;
};

const BasisSplitLine = ({
  testId,
  infoTestId,
  text,
  infoLabel,
  definition,
}: Readonly<BasisSplitLineProps>) => {
  const [open, setOpen] = useState(false);
  const [pinned, setPinned] = useState(false);

  return (
    <span className="flex flex-col gap-1">
      <span className="flex items-center gap-1">
        <span
          data-testid={testId}
          className="text-sm text-muted-foreground tabular-nums"
        >
          {text}
        </span>
        <Tooltip open={pinned || open} onOpenChange={setOpen}>
          <TooltipTrigger
            data-testid={infoTestId}
            type="button"
            aria-label={infoLabel}
            className="inline-flex size-5 items-center justify-center rounded-full text-muted-foreground hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            onPointerEnter={() => setOpen(true)}
            onPointerLeave={() => setOpen(false)}
            onFocus={() => setOpen(true)}
            onBlur={() => {
              setOpen(false);
              setPinned(false);
            }}
            onClick={() => setPinned(true)}
          >
            <Info className="size-3.5" aria-hidden="true" />
          </TooltipTrigger>
          <TooltipContent>{definition}</TooltipContent>
        </Tooltip>
      </span>
    </span>
  );
};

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
  const withProceeds = snapshot.realised.filter(
    (row) => row.proceedsMinor !== null,
  );

  if (withProceeds.length > 0) {
    const gainMinor = realisedTotal(withProceeds);

    return gainMinor === null
      ? { kind: "withheld", currencies: realisedCurrencies(withProceeds) }
      : { kind: "gain", gainMinor, currency: snapshot.currency };
  }

  const costRows = snapshot.realised.filter(
    (row) => row.currenciesPresent.length > 0,
  );

  if (costRows.length === 0) {
    return { kind: "absent" };
  }

  return {
    kind: "cost",
    basisMinor: costRows.reduce((total, row) => total + row.basisMinor, 0),
    unbackedSats: costRows.reduce((total, row) => total + row.unbackedSats, 0),
    currency: snapshot.currency,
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
  const valueMinor = snapshot.totalValueMinor;
  const gain = snapshot.gain;
  const isGainPositive = (gain?.gainMinor ?? 0) >= 0;
  const realised = realisedReading(snapshot);
  const referenceTimestamp = reference?.timestamp ?? null;
  const view = useMemo(
    () =>
      referenceTimestamp === null
        ? { points: [], change: null }
        : buildPortfolioRangeView(snapshot, range, referenceTimestamp),
    [snapshot, range, referenceTimestamp],
  );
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
                <BasisSplitLine
                  testId="portfolio-cost-basis-known"
                  infoTestId="portfolio-cost-basis-known-info"
                  text={t("costBasisKnown", {
                    amount: formatFiat(
                      snapshot.coverage.knownBasisMinor,
                      currency,
                      locale,
                      { scale: "minor" },
                    ),
                  })}
                  infoLabel={t("costBasisKnownInfo")}
                  definition={t("costBasisKnownDefinition")}
                />
                <BasisSplitLine
                  testId="portfolio-cost-basis-estimated"
                  infoTestId="portfolio-cost-basis-estimated-info"
                  text={t("costBasisEstimated", {
                    amount: formatFiat(
                      snapshot.coverage.estimatedBasisMinor,
                      currency,
                      locale,
                      { scale: "minor" },
                    ),
                  })}
                  infoLabel={t("costBasisEstimatedInfo")}
                  definition={t("costBasisEstimatedDefinition")}
                />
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
            <span>
              {t("coverageUnknown", {
                sats: formatSats(snapshot.coverage.unknownSats, locale),
              })}
            </span>
          </div>
        ) : null}

        <div data-testid="portfolio-summary" className="@container/summary">
          <div
            data-testid="portfolio-summary-grid"
            className="grid grid-cols-1 gap-4 @min-[24rem]/summary:grid-cols-2 @min-[44rem]/summary:grid-cols-3"
          >
            <div className="flex min-w-0 flex-col gap-1 rounded-lg bg-muted/50 p-3">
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
                      "flex min-w-0 flex-wrap items-center gap-2 text-lg font-medium tabular-nums",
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
                      amount: formatSignedDelta(
                        gain.btcComponentMinor,
                        locale,
                        {
                          unit: "fiat",
                          currency,
                          scale: "minor",
                        },
                      ),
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

            <div className="flex min-w-0 flex-col gap-1 rounded-lg bg-muted/50 p-3">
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

            <div className="flex min-w-0 flex-col gap-1 rounded-lg bg-muted/50 p-3">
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
                    "flex min-w-0 flex-wrap items-center gap-2 text-lg font-medium tabular-nums",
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
