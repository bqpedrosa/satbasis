"use client";

import type { Source, SourceKind, StatementRecord } from "@zk-sats/core";
import { useLocale, useTranslations } from "next-intl";
import { type ReactNode, useId, useState } from "react";
import { Button } from "@/components/ui";
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { useSourceEventCount, useSourceStatements } from "@/hooks";
import { cn, formatDate } from "@/lib";
import { CoinbaseCsvForm } from "./coinbase-csv-form";
import { SourceApiKeyTab } from "./source-api-key-tab";
import { SourceWalletPanel } from "./source-wallet-panel";
import { StrikeCsvForm } from "./strike-csv-form";
import { UnrecognisedRowGroups } from "./unrecognised-rows";

const DAY_FORMAT: Intl.DateTimeFormatOptions = {
  year: "numeric",
  month: "short",
  day: "numeric",
};

const LANDED_FORMAT: Intl.DateTimeFormatOptions = {
  ...DAY_FORMAT,
  hour: "2-digit",
  minute: "2-digit",
};

type DrawerTab = "statements" | "apiKey";

const DRAWER_TABS: Record<SourceKind, readonly DrawerTab[]> = {
  strike: ["statements", "apiKey"],
  coinbase: ["statements", "apiKey"],
  wallet: [],
  manual: ["statements"],
};

type SourceDetailsDrawerProps = {
  source: Source;
  onOpenChange: (open: boolean) => void;
};

type StatementRecordCardProps = {
  record: StatementRecord;
};

const StatementRecordCard = ({
  record,
}: Readonly<StatementRecordCardProps>) => {
  const t = useTranslations("Sources");
  const locale = useLocale();

  return (
    <div
      data-testid="statements-record"
      className="flex min-w-0 flex-col gap-1 rounded-lg border p-2.5 text-sm"
    >
      <p
        data-testid="statements-record-file"
        className="wrap-anywhere font-medium"
      >
        {record.fileName}
      </p>
      <p
        data-testid="statements-record-format"
        className="text-xs text-muted-foreground"
      >
        {t(`statements.formats.${record.format}`)}
      </p>
      <p
        data-testid="statements-record-period"
        className="text-xs text-muted-foreground"
      >
        {record.period === null
          ? t("statements.noPeriod")
          : t("statements.period", {
              from: formatDate(record.period.from, locale, DAY_FORMAT),
              to: formatDate(record.period.to, locale, DAY_FORMAT),
            })}
      </p>
      <p
        data-testid="statements-record-imported"
        className="text-xs text-muted-foreground"
      >
        {t("statements.landed", {
          date: formatDate(record.importedAt, locale, LANDED_FORMAT),
        })}
      </p>
      {record.unrecognisedRows.length === 0 ? null : (
        <div className="flex flex-col gap-1">
          <p
            data-testid="statements-unreadable"
            className="text-xs text-destructive"
          >
            {t("statements.unreadable")}
          </p>
          <UnrecognisedRowGroups
            rows={record.unrecognisedRows}
            testIdPrefix="statements"
          />
        </div>
      )}
    </div>
  );
};

export const SourceDetailsDrawer = ({
  source,
  onOpenChange,
}: Readonly<SourceDetailsDrawerProps>) => {
  const t = useTranslations("Sources");
  const eventCount = useSourceEventCount(source.id);
  const statements = useSourceStatements(source.id);
  const drawerTabs = DRAWER_TABS[source.kind];
  const [selectedTab, setSelectedTab] = useState<DrawerTab>("statements");
  const tabIdPrefix = useId().replace(/:/g, "");
  const statementsTabId = `${tabIdPrefix}-tab-statements`;
  const apiKeyTabId = `${tabIdPrefix}-tab-api-key`;
  const panelId = `${tabIdPrefix}-panel`;

  const handleSelectTab = (tab: DrawerTab): void => {
    setSelectedTab(tab);
  };

  const renderEntries = (): ReactNode => (
    <div className="flex flex-col gap-1 pb-2 pt-4">
      <p className="text-xs text-muted-foreground">{t("statements.entries")}</p>
      {eventCount.status === "checking" ? (
        <p data-testid="statements-entries-checking" className="text-sm">
          {t("statements.entriesChecking")}
        </p>
      ) : eventCount.status === "failed" ? (
        <p data-testid="statements-entries-failed" className="text-sm">
          {t("statements.entriesFailed")}
        </p>
      ) : (
        <p data-testid="statements-entries" className="text-sm">
          {eventCount.count}
        </p>
      )}
    </div>
  );

  const renderNoRecords = (): ReactNode => {
    if (eventCount.status === "settled" && eventCount.count > 0) {
      return (
        <p data-testid="statements-without-record" className="text-sm">
          {t("statements.withoutRecord", { count: eventCount.count })}
        </p>
      );
    }

    return (
      <p data-testid="statements-empty" className="text-sm">
        {t("statements.empty")}
      </p>
    );
  };

  const renderStatements = (): ReactNode => (
    <div
      data-testid="source-details-statements"
      className="flex flex-col gap-2"
    >
      <p className="text-xs text-muted-foreground">{t("statements.records")}</p>
      {statements.status === "checking" ? (
        <p data-testid="statements-checking" className="text-sm">
          {t("statements.checking")}
        </p>
      ) : statements.status === "failed" ? (
        <div className="flex flex-col items-start gap-2">
          <p data-testid="statements-failed" className="text-sm">
            {t("statements.failed")}
          </p>
          <Button
            type="button"
            variant="outline"
            size="sm"
            data-testid="statements-retry"
            onClick={statements.retry}
          >
            {t("statements.retry")}
          </Button>
        </div>
      ) : statements.records.length === 0 ? (
        renderNoRecords()
      ) : (
        [...statements.records]
          .sort((a, b) => b.importedAt - a.importedAt)
          .map((record) => (
            <StatementRecordCard
              key={`${record.sourceId}/${record.fileName}`}
              record={record}
            />
          ))
      )}
    </div>
  );

  const renderStatementsPanel = (): ReactNode => (
    <div
      data-testid="source-details-drawer-body"
      className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto px-4 pb-4"
    >
      <p className="text-sm text-muted-foreground">
        {t("statements.description")}
      </p>
      {source.kind === "strike" || source.kind === "coinbase" ? (
        <div className="flex flex-col gap-2">
          <p className="text-xs text-muted-foreground">
            {t("statements.addTitle")}
          </p>
          {source.kind === "strike" ? (
            <StrikeCsvForm boundAccount={source} />
          ) : (
            <CoinbaseCsvForm boundAccount={source} />
          )}
        </div>
      ) : null}
      {renderEntries()}
      {renderStatements()}
    </div>
  );

  const renderWalletPanel = (): ReactNode => (
    <div
      data-testid="source-details-drawer-body"
      className="flex min-h-0 flex-1 flex-col px-4 pb-4"
    >
      <SourceWalletPanel source={source} />
    </div>
  );

  return (
    <Sheet open onOpenChange={onOpenChange}>
      <SheetContent
        data-testid="source-details-drawer"
        side="right"
        closeLabel={t("close")}
        className="data-[side=right]:w-full data-[side=right]:sm:max-w-2xl"
      >
        <SheetHeader className="shrink-0">
          <SheetTitle>{source.label}</SheetTitle>
          {source.kind === "wallet" ? renderEntries() : null}
        </SheetHeader>
        {drawerTabs.length > 1 ? (
          <div
            role="tablist"
            aria-label={t("drawer.tabs")}
            className="flex shrink-0 gap-1 px-4"
          >
            <button
              type="button"
              role="tab"
              id={statementsTabId}
              aria-selected={selectedTab === "statements"}
              aria-controls={panelId}
              data-testid="source-details-tab-statements"
              onClick={() => handleSelectTab("statements")}
              className={cn(
                "border-b-2 cursor-pointer px-2 py-1 text-sm hover:bg-muted",
                selectedTab === "statements"
                  ? "border-foreground font-medium"
                  : "border-transparent text-muted-foreground",
              )}
            >
              {t("drawer.statements")}
            </button>
            <button
              type="button"
              role="tab"
              id={apiKeyTabId}
              aria-selected={selectedTab === "apiKey"}
              aria-controls={panelId}
              data-testid="source-details-tab-api-key"
              onClick={() => handleSelectTab("apiKey")}
              className={cn(
                "border-b-2 cursor-pointer px-2 py-1 text-sm hover:bg-muted",
                selectedTab === "apiKey"
                  ? "border-foreground font-medium"
                  : "border-transparent text-muted-foreground",
              )}
            >
              {t("drawer.apiKey")}
            </button>
          </div>
        ) : null}
        {drawerTabs.length > 1 ? (
          selectedTab === "apiKey" ? (
            <div
              role="tabpanel"
              id={panelId}
              aria-labelledby={apiKeyTabId}
              data-testid="source-details-drawer-body"
              className="min-h-0 flex-1 overflow-y-auto px-4 pb-4"
            >
              <SourceApiKeyTab source={source} />
            </div>
          ) : (
            <div
              role="tabpanel"
              id={panelId}
              aria-labelledby={statementsTabId}
              className="flex min-h-0 flex-1 flex-col"
            >
              {renderStatementsPanel()}
            </div>
          )
        ) : source.kind === "wallet" ? (
          renderWalletPanel()
        ) : (
          renderStatementsPanel()
        )}
      </SheetContent>
    </Sheet>
  );
};
