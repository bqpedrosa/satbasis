"use client";

import type { Source, StatementRecord } from "@zk-sats/core";
import { useLocale, useTranslations } from "next-intl";
import type { ReactNode } from "react";
import { Button } from "@/components/ui";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { useSourceEventCount, useSourceStatements } from "@/hooks";
import { formatDate } from "@/lib";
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

type SourceStatementsDialogProps = {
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

export const SourceStatementsDialog = ({
  source,
  onOpenChange,
}: Readonly<SourceStatementsDialogProps>) => {
  const t = useTranslations("Sources");
  const eventCount = useSourceEventCount(source.id);
  const statements = useSourceStatements(source.id);

  const renderNoRecords = (): ReactNode => {
    if (source.kind === "wallet") {
      return (
        <p data-testid="statements-wallet" className="text-sm">
          {t("statements.wallet")}
        </p>
      );
    }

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

  return (
    <Dialog open onOpenChange={onOpenChange}>
      <DialogContent
        data-testid="source-statements-dialog"
        closeLabel={t("close")}
      >
        <DialogHeader>
          <DialogTitle>
            {t("statements.title", { label: source.label })}
          </DialogTitle>
          <DialogDescription>{t("statements.description")}</DialogDescription>
        </DialogHeader>
        <div className="flex min-w-0 flex-col gap-3">
          <div className="flex flex-col gap-1">
            <p className="text-xs text-muted-foreground">
              {t("statements.entries")}
            </p>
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
          <div className="flex flex-col gap-2">
            <p className="text-xs text-muted-foreground">
              {t("statements.records")}
            </p>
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
              statements.records.map((record) => (
                <StatementRecordCard
                  key={`${record.sourceId}/${record.fileName}`}
                  record={record}
                />
              ))
            )}
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
};
