"use client";

import {
  downsampleValuePointsLttb,
  type PortfolioValuePoint,
  type RangeValue,
} from "@satbasis/core";
import { useLocale, useTranslations } from "next-intl";
import { useId, useMemo } from "react";
import { Area, AreaChart, CartesianGrid, XAxis, YAxis } from "recharts";
import { useChartAnimation } from "@/components/chart-animation";
import {
  type ChartConfig,
  ChartContainer,
  ChartTooltip,
  ChartTooltipContent,
} from "@/components/ui/chart";
import { type Currency, formatDate, formatFiat } from "@/lib";
import { RANGE_TICK_OPTIONS } from "./range-ticks";

type PortfolioValueChartProps = {
  points: readonly PortfolioValuePoint[];
  currency: Currency;
  range: RangeValue;
};

export const PortfolioValueChart = ({
  points,
  currency,
  range,
}: Readonly<PortfolioValueChartProps>) => {
  const locale = useLocale();
  const t = useTranslations("Portfolio");
  const gradientId = `portfolio-fill-${useId().replaceAll(":", "")}`;
  const config = {
    value: {
      label: t("chartSeries"),
      color: "var(--chart-2)",
    },
  } satisfies ChartConfig;
  const data = useMemo(
    () =>
      downsampleValuePointsLttb(points).map((point) => ({
        timestamp: point.timestamp,
        value: point.valueMinor,
      })),
    [points],
  );
  const { containerRef, isAnimationActive } = useChartAnimation({
    currency,
    range,
    points,
  });

  return (
    <div ref={containerRef} className="w-full">
      <ChartContainer
        config={config}
        className="h-64 w-full"
        aria-label={t("chartLabel")}
      >
        <AreaChart data={data} accessibilityLayer>
          <defs>
            <linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
              <stop
                offset="5%"
                stopColor="var(--color-value)"
                stopOpacity={0.35}
              />
              <stop
                offset="95%"
                stopColor="var(--color-value)"
                stopOpacity={0}
              />
            </linearGradient>
          </defs>
          <CartesianGrid vertical={false} strokeDasharray="3 3" />
          <XAxis
            dataKey="timestamp"
            type="number"
            scale="time"
            domain={["dataMin", "dataMax"]}
            tickLine={false}
            axisLine={false}
            minTickGap={48}
            tickFormatter={(value: number) =>
              formatDate(value, locale, RANGE_TICK_OPTIONS[range])
            }
          />
          <YAxis hide domain={["dataMin", "dataMax"]} />
          <ChartTooltip
            content={
              <ChartTooltipContent
                labelFormatter={(_label, payload) => {
                  const timestamp = payload?.[0]?.payload?.timestamp;

                  return typeof timestamp === "number"
                    ? formatDate(timestamp, locale, {
                        dateStyle: "medium",
                        timeStyle: "short",
                      })
                    : null;
                }}
                formatter={(value) =>
                  formatFiat(Number(value), currency, locale, {
                    scale: "minor",
                  })
                }
              />
            }
          />
          <Area
            type="monotone"
            dataKey="value"
            stroke="var(--color-value)"
            strokeWidth={2}
            fill={`url(#${gradientId})`}
            isAnimationActive={isAnimationActive}
          />
        </AreaChart>
      </ChartContainer>
    </div>
  );
};
