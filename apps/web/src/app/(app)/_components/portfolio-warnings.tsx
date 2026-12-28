"use client";

import type {
  PortfolioWarning,
  PortfolioWarningKind,
  Source,
} from "@satbasis/core";
import Link from "next/link";
import { useLocale, useTranslations } from "next-intl";
import { MobileDisclosure } from "@/components/mobile-disclosure";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui";
import { formatDate, formatSats } from "@/lib";

const WARNING_TARGETS: Record<PortfolioWarningKind, string> = {
  unknownBasis: "/activity",
  pendingOutflow: "/activity",
  pendingDoubleCount: "/activity",
  backupAge: "/settings",
  syncError: "/sources",
  underivedSpend: "/activity",
  walletUnlinkedOutput: "/sources",
  walletShortWalk: "/sources",
  estimatedBasisOutflow: "/activity",
  statementLag: "/sources",
  statementLagUnexplained: "/sources",
  statementLagStale: "/sources",
  statementLagUnreconciled: "/sources",
};

const SYNCED_FORMAT: Intl.DateTimeFormatOptions = {
  month: "short",
  day: "numeric",
  hour: "2-digit",
  minute: "2-digit",
};

type PortfolioWarningsProps = {
  warnings: readonly PortfolioWarning[];
  sources: readonly Source[];
  mobile?: boolean;
};

const messageKey = (
  warning: PortfolioWarning,
  lastSyncedAt: number | null,
): string => {
  if (warning.kind === "backupAge" && warning.count === null) {
    return "warnings.backupAgeNever";
  }

  if (warning.kind === "walletUnlinkedOutput" && lastSyncedAt === null) {
    return "warnings.walletUnlinkedOutputNeverSynced";
  }

  return `warnings.${warning.kind}`;
};

export const PortfolioWarnings = ({
  warnings,
  sources,
  mobile = false,
}: Readonly<PortfolioWarningsProps>) => {
  const t = useTranslations("Portfolio");
  const locale = useLocale();

  if (warnings.length === 0) {
    return null;
  }

  const syncedAt = new Map(
    sources.map((source) => [source.id, source.lastSyncedAt] as const),
  );

  const card = (
    <Card data-testid="portfolio-warnings">
      <CardHeader>
        <CardTitle>{t("warningsTitle")}</CardTitle>
      </CardHeader>
      <CardContent>
        <ul className="flex flex-col gap-2">
          {warnings.map((warning) => {
            const lastSyncedAt =
              warning.kind === "walletUnlinkedOutput" &&
              warning.sourceId !== null
                ? (syncedAt.get(warning.sourceId) ?? null)
                : null;

            return (
              <li key={warning.id}>
                <Link
                  href={WARNING_TARGETS[warning.kind]}
                  className="text-sm text-primary underline-offset-4 hover:underline"
                >
                  {t(messageKey(warning, lastSyncedAt), {
                    count: warning.count ?? 0,
                    label: warning.label ?? "",
                    sats: formatSats(warning.sats ?? 0, locale),
                    lastSyncedAt:
                      lastSyncedAt === null
                        ? ""
                        : formatDate(lastSyncedAt, locale, SYNCED_FORMAT),
                    checkedAt:
                      warning.checkedAt === null
                        ? ""
                        : formatDate(warning.checkedAt, locale, SYNCED_FORMAT),
                  })}
                </Link>
              </li>
            );
          })}
        </ul>
      </CardContent>
    </Card>
  );

  return mobile ? (
    <MobileDisclosure
      label={t("warningsTitle")}
      summary={t("warningsSummary", { count: warnings.length })}
      testIdPrefix="warnings"
    >
      {card}
    </MobileDisclosure>
  ) : (
    card
  );
};
