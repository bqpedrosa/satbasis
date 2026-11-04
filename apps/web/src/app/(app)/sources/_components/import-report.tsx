"use client";

import {
  type CsvImportReport,
  type CsvImportUnrecognisedRow,
  csvImportRowClass,
} from "@zk-sats/core";
import { useTranslations } from "next-intl";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui";

type ImportReportProps = {
  reports: CsvImportReport[];
};

type UnrecognisedRowListProps = {
  rows: readonly CsvImportUnrecognisedRow[];
  testId: string;
};

const UnrecognisedRowList = ({
  rows,
  testId,
}: Readonly<UnrecognisedRowListProps>) => {
  const t = useTranslations("Sources");

  return (
    <ul className="flex flex-col gap-1">
      {rows.map((row) => (
        <li
          key={row.line}
          data-testid={testId}
          className="flex min-w-0 flex-col rounded-lg border px-2.5 py-1.5"
        >
          <span className="text-xs text-muted-foreground">
            {t("report.line", { line: row.line })} ·{" "}
            {t(`report.reasons.${row.reason}`)}
          </span>
          <span className="wrap-anywhere font-mono text-xs">{row.raw}</span>
        </li>
      ))}
    </ul>
  );
};

export const ImportReport = ({ reports }: Readonly<ImportReportProps>) => {
  const t = useTranslations("Sources");

  return (
    <div
      data-testid="sources-import-report"
      className="flex min-w-0 flex-col gap-3"
    >
      <p className="text-sm font-medium">{t("report.title")}</p>
      {reports.map((report) => {
        const outOfScopeRows = report.unrecognisedRows.filter(
          (row) => csvImportRowClass(row.reason) === "outOfScope",
        );
        const notReadRows = report.unrecognisedRows.filter(
          (row) => csvImportRowClass(row.reason) !== "outOfScope",
        );

        return (
          <Card key={report.fileName} className="min-w-0">
            <CardHeader>
              <CardTitle className="wrap-anywhere text-sm">
                {report.fileName}
              </CardTitle>
            </CardHeader>
            <CardContent className="flex flex-col gap-2 text-sm">
              <p
                data-testid="report-counts"
                className="flex flex-wrap gap-x-3 gap-y-1 text-muted-foreground"
              >
                <span>{t("report.imported", { count: report.imported })}</span>
                <span>{t("report.updated", { count: report.updated })}</span>
                <span>{t("report.skipped", { count: report.skipped })}</span>
                <span>
                  {t("report.duplicated", { count: report.duplicated })}
                </span>
              </p>
              {outOfScopeRows.length === 0 ? null : (
                <div className="flex flex-col gap-1">
                  <p
                    data-testid="report-out-of-scope"
                    className="text-muted-foreground"
                  >
                    {t("report.outOfScope", {
                      count: outOfScopeRows.length,
                    })}
                  </p>
                  <UnrecognisedRowList
                    rows={outOfScopeRows}
                    testId="report-out-of-scope-row"
                  />
                </div>
              )}
              {notReadRows.length === 0 ? null : (
                <div className="flex flex-col gap-1">
                  <p
                    data-testid="report-unrecognised"
                    className="text-destructive"
                  >
                    {t("report.unrecognised", {
                      count: notReadRows.length,
                    })}
                  </p>
                  <UnrecognisedRowList
                    rows={notReadRows}
                    testId="report-unrecognised-row"
                  />
                </div>
              )}
            </CardContent>
          </Card>
        );
      })}
    </div>
  );
};
