"use client";

import {
  type CsvImportRowClass,
  type CsvImportUnrecognisedRow,
  csvImportRowClass,
} from "@satbasis/core";
import { useTranslations } from "next-intl";
import { useState } from "react";

type UnrecognisedRowGroupsProps = {
  rows: readonly CsvImportUnrecognisedRow[];
  testIdPrefix: string;
};

type UnrecognisedRowListProps = {
  rows: readonly CsvImportUnrecognisedRow[];
  testId: string;
  rawTestId: string;
};

const UNRECOGNISED_ROW_GROUPS = [
  {
    rowClass: "outOfScope",
    testId: "out-of-scope",
    label: "report.outOfScope",
    tone: "text-muted-foreground",
  },
  {
    rowClass: "notRead",
    testId: "unrecognised",
    label: "report.unrecognised",
    tone: "text-destructive",
  },
] as const;

const toggleValue = <T,>(values: readonly T[], value: T): readonly T[] =>
  values.includes(value)
    ? values.filter((existing) => existing !== value)
    : [...values, value];

export const countUnrecognisedRows = (
  rows: readonly CsvImportUnrecognisedRow[],
  rowClass: CsvImportRowClass,
): number =>
  rows.filter((row) => csvImportRowClass(row.reason) === rowClass).length;

const UnrecognisedRowList = ({
  rows,
  testId,
  rawTestId,
}: Readonly<UnrecognisedRowListProps>) => {
  const t = useTranslations("Sources");
  const [revealed, setRevealed] = useState<readonly number[]>([]);

  return (
    <ul className="flex flex-col gap-1">
      {rows.map((row) => {
        const isRevealed = revealed.includes(row.line);

        return (
          <li
            key={row.line}
            data-testid={testId}
            className="flex min-w-0 flex-wrap items-baseline gap-x-2"
          >
            <span className="text-xs text-muted-foreground">
              {t("report.line", { line: row.line })} ·{" "}
              {t(`report.reasons.${row.reason}`)}
            </span>
            <button
              type="button"
              data-testid={rawTestId}
              aria-expanded={isRevealed}
              className="text-xs text-muted-foreground underline underline-offset-3"
              onClick={() =>
                setRevealed((current) => toggleValue(current, row.line))
              }
            >
              {t("report.rawRow")}
            </button>
            {isRevealed ? (
              <span className="wrap-anywhere min-w-0 basis-full font-mono text-xs">
                {row.raw}
              </span>
            ) : null}
          </li>
        );
      })}
    </ul>
  );
};

export const UnrecognisedRowGroups = ({
  rows,
  testIdPrefix,
}: Readonly<UnrecognisedRowGroupsProps>) => {
  const t = useTranslations("Sources");
  const [expanded, setExpanded] = useState<readonly CsvImportRowClass[]>([]);

  const handleToggleGroup = (rowClass: CsvImportRowClass): void => {
    setExpanded((current) => toggleValue(current, rowClass));
  };

  return (
    <>
      {UNRECOGNISED_ROW_GROUPS.map((group) => {
        const groupRows = rows.filter(
          (row) => csvImportRowClass(row.reason) === group.rowClass,
        );

        if (groupRows.length === 0) {
          return null;
        }

        const isExpanded = expanded.includes(group.rowClass);

        return (
          <div key={group.rowClass} className="flex flex-col gap-1">
            <button
              type="button"
              data-testid={`${testIdPrefix}-${group.testId}`}
              aria-expanded={isExpanded}
              className={`${group.tone} self-start text-left`}
              onClick={() => handleToggleGroup(group.rowClass)}
            >
              {t(group.label, { count: groupRows.length })}
            </button>
            {isExpanded ? (
              <UnrecognisedRowList
                rows={groupRows}
                testId={`${testIdPrefix}-${group.testId}-row`}
                rawTestId={`${testIdPrefix}-row-raw-toggle`}
              />
            ) : null}
          </div>
        );
      })}
    </>
  );
};
