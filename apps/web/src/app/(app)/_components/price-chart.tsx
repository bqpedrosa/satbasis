"use client";

import {
  downsamplePricePointsLttb,
  type PricePoint,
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

const CHART_CONFIG = {
  price: {
    label: "BTC",
    color: "var(--chart-1)",
  },
} satisfies ChartConfig;

type PriceChartProps = {
  points: readonly PricePoint[];
  currency: Currency;
  range: RangeValue;
};

export const PriceChart = ({
  points,
  currency,
  range,
}: Readonly<PriceChartProps>) => {
  const locale = useLocale();
  const t = useTranslations("Price");
  const gradientId = `price-fill-${useId().replaceAll(":", "")}`;
  const data = useMemo(
    () =>
      downsamplePricePointsLttb(points).map((point) => ({
        timestamp: point.timestamp,
        price: point.price,
      })),
    [points],
  );
  const { containerRef, isAnimationActive } = useChartAnimation({
    points,
    range,
    currency,
  });

  return (
    <div ref={containerRef} className="w-full">
      <ChartContainer
        config={CHART_CONFIG}
        className="h-64 w-full"
        aria-label={t("chartLabel")}
      >
        <AreaChart data={data} accessibilityLayer>
          <defs>
            <linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
              <stop
                offset="5%"
                stopColor="var(--color-price)"
                stopOpacity={0.35}
              />
              <stop
                offset="95%"
                stopColor="var(--color-price)"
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
                    scale: "major",
                  })
                }
              />
            }
          />
          <Area
            type="monotone"
            dataKey="price"
            stroke="var(--color-price)"
            strokeWidth={2}
            fill={`url(#${gradientId})`}
            isAnimationActive={isAnimationActive}
          />
        </AreaChart>
      </ChartContainer>
    </div>
  );
};
