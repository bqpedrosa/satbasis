"use client";

import type { CsvImportReport } from "@zk-sats/core";
import { useTranslations } from "next-intl";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui";

type ImportReportProps = {
  reports: CsvImportReport[];
};

export const ImportReport = ({ reports }: Readonly<ImportReportProps>) => {
  const t = useTranslations("Sources");

  return (
    <div
      data-testid="sources-import-report"
      className="flex min-w-0 flex-col gap-3"
    >
      <p className="text-sm font-medium">{t("report.title")}</p>
      {reports.map((report) => (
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
            {report.unrecognisedRows.length === 0 ? null : (
              <div className="flex flex-col gap-1">
                <p
                  data-testid="report-unrecognised"
                  className="text-destructive"
                >
                  {t("report.unrecognised", {
                    count: report.unrecognisedRows.length,
                  })}
                </p>
                <ul className="flex flex-col gap-1">
                  {report.unrecognisedRows.map((row) => (
                    <li
                      key={row.line}
                      data-testid="report-unrecognised-row"
                      className="flex min-w-0 flex-col rounded-lg border px-2.5 py-1.5"
                    >
                      <span className="text-xs text-muted-foreground">
                        {t("report.line", { line: row.line })} ·{" "}
                        {t(`report.reasons.${row.reason}`)}
                      </span>
                      <span className="wrap-anywhere font-mono text-xs">
                        {row.raw}
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </CardContent>
        </Card>
      ))}
    </div>
  );
};
