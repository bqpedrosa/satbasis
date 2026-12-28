"use client";

import type { CsvImportReport } from "@satbasis/core";
import { ChevronDown } from "lucide-react";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui";
import { cn } from "@/lib";
import {
  countUnrecognisedRows,
  UnrecognisedRowGroups,
} from "./unrecognised-rows";

type ImportReportProps = {
  reports: CsvImportReport[];
};

const toggleValue = <T,>(values: readonly T[], value: T): readonly T[] =>
  values.includes(value)
    ? values.filter((existing) => existing !== value)
    : [...values, value];

export const ImportReport = ({ reports }: Readonly<ImportReportProps>) => {
  const t = useTranslations("Sources");
  const [expandedFiles, setExpandedFiles] = useState<readonly string[]>([]);

  const totals = reports.reduce(
    (sum, report) => ({
      imported: sum.imported + report.imported,
      updated: sum.updated + report.updated,
      duplicated: sum.duplicated + report.duplicated,
      unreadable:
        sum.unreadable +
        countUnrecognisedRows(report.unrecognisedRows, "notRead"),
      outOfScope:
        sum.outOfScope +
        countUnrecognisedRows(report.unrecognisedRows, "outOfScope"),
    }),
    { imported: 0, updated: 0, duplicated: 0, unreadable: 0, outOfScope: 0 },
  );

  return (
    <div
      data-testid="sources-import-report"
      className="flex min-w-0 flex-col gap-3"
    >
      <p className="text-sm font-medium">{t("report.title")}</p>
      <p
        data-testid="report-summary"
        className="flex flex-wrap gap-x-3 gap-y-1 text-sm text-muted-foreground"
      >
        <span>{t("report.imported", { count: totals.imported })}</span>
        <span>{t("report.updated", { count: totals.updated })}</span>
        <span>{t("report.duplicated", { count: totals.duplicated })}</span>
        <span
          data-testid="report-summary-unreadable"
          className="text-destructive"
        >
          {t("report.unrecognised", { count: totals.unreadable })}
        </span>
        {totals.outOfScope === 0 ? null : (
          <span data-testid="report-summary-out-of-scope">
            {t("report.outOfScope", { count: totals.outOfScope })}
          </span>
        )}
      </p>
      {reports.map((report) => {
        const isExpanded = expandedFiles.includes(report.fileName);

        return (
          <Card key={report.fileName} className="min-w-0">
            <CardHeader>
              <CardTitle className="wrap-anywhere text-sm">
                <button
                  type="button"
                  data-testid="report-file-toggle"
                  aria-expanded={isExpanded}
                  className="flex w-full items-center justify-between gap-2 text-left"
                  onClick={() =>
                    setExpandedFiles((current) =>
                      toggleValue(current, report.fileName),
                    )
                  }
                >
                  <span className="wrap-anywhere">{report.fileName}</span>
                  <span className="sr-only">
                    {t(
                      isExpanded
                        ? "report.toggle.collapse"
                        : "report.toggle.expand",
                    )}
                  </span>
                  <ChevronDown
                    aria-hidden="true"
                    className={cn(
                      "size-4 shrink-0 transition-transform",
                      isExpanded && "rotate-180",
                    )}
                  />
                </button>
              </CardTitle>
            </CardHeader>
            {isExpanded ? (
              <CardContent className="flex flex-col gap-2 text-sm">
                <p
                  data-testid="report-counts"
                  className="flex flex-wrap gap-x-3 gap-y-1 text-muted-foreground"
                >
                  <span>
                    {t("report.imported", { count: report.imported })}
                  </span>
                  <span>{t("report.updated", { count: report.updated })}</span>
                  <span>{t("report.skipped", { count: report.skipped })}</span>
                  <span>
                    {t("report.duplicated", { count: report.duplicated })}
                  </span>
                </p>
                <UnrecognisedRowGroups
                  rows={report.unrecognisedRows}
                  testIdPrefix="report"
                />
              </CardContent>
            ) : null}
          </Card>
        );
      })}
    </div>
  );
};
