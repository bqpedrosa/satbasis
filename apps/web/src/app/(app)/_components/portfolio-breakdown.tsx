"use client";

import { useLocale, useTranslations } from "next-intl";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui";
import {
  type DerivedPortfolioSnapshot,
  formatDate,
  formatFiat,
  formatSats,
} from "@/lib";

type PortfolioBreakdownProps = {
  snapshot: Pick<DerivedPortfolioSnapshot, "breakdown">;
};

export const PortfolioBreakdown = ({
  snapshot,
}: Readonly<PortfolioBreakdownProps>) => {
  const t = useTranslations("Portfolio");
  const locale = useLocale();
  const labelOf = (
    entry: DerivedPortfolioSnapshot["breakdown"][number],
  ): string | null => {
    switch (entry.kind) {
      case "unknownBasis":
        return t("breakdownUnknownBasis");
      case "unknownSource":
        return entry.label === null
          ? t("breakdownUnknownSource")
          : t("breakdownRemovedSource", { label: entry.label });
      default:
        return entry.label;
    }
  };

  return (
    <Card data-testid="portfolio-breakdown">
      <CardHeader>
        <CardTitle>{t("breakdownTitle")}</CardTitle>
      </CardHeader>
      <CardContent>
        <ul className="flex flex-col divide-y">
          {snapshot.breakdown.map((entry) => (
            <li
              key={`${entry.kind}:${entry.sourceId ?? "unknown"}`}
              className="flex items-center justify-between gap-4 py-2 first:pt-0 last:pb-0"
            >
              <div className="flex flex-col">
                <span className="text-sm font-medium">{labelOf(entry)}</span>
                <span className="text-xs text-muted-foreground tabular-nums">
                  {entry.uncountedSats > 0
                    ? t("breakdownSatsCounted", {
                        sats: formatSats(entry.sats, locale),
                      })
                    : entry.observedSats === null || entry.checkedAt === null
                      ? t("breakdownSats", {
                          sats: formatSats(entry.sats, locale),
                        })
                      : t("breakdownSatsCanonical", {
                          sats: formatSats(entry.sats, locale),
                        })}
                </span>
                {entry.observedSats !== null && entry.checkedAt !== null && (
                  <span className="text-xs text-muted-foreground tabular-nums">
                    {t("breakdownObservedSats", {
                      sats: formatSats(entry.observedSats, locale),
                      date: formatDate(entry.checkedAt, locale, {
                        year: "numeric",
                        month: "short",
                        day: "numeric",
                        hour: "2-digit",
                        minute: "2-digit",
                      }),
                    })}
                  </span>
                )}
                {entry.uncountedSats > 0 && (
                  <span className="text-xs text-muted-foreground tabular-nums">
                    {t("breakdownUncountedSats", {
                      sats: formatSats(entry.uncountedSats, locale),
                    })}
                  </span>
                )}
                {entry.unknownBasisSats > 0 &&
                  entry.kind !== "unknownBasis" && (
                    <span className="text-xs text-muted-foreground tabular-nums">
                      {t("breakdownUnknownBasisPortion", {
                        sats: formatSats(entry.unknownBasisSats, locale),
                        value: formatFiat(
                          entry.unknownBasisValueMinor,
                          entry.currency,
                          locale,
                          { scale: "minor" },
                        ),
                      })}
                    </span>
                  )}
              </div>
              <span className="text-sm font-medium tabular-nums">
                {formatFiat(entry.valueMinor, entry.currency, locale, {
                  scale: "minor",
                })}
              </span>
            </li>
          ))}
        </ul>
      </CardContent>
    </Card>
  );
};
