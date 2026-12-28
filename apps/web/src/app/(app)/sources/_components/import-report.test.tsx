import { makeDemoCsvImportReport } from "@satbasis/core/fixtures";
import { fireEvent, render, screen, within } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { describe, expect, it } from "vitest";
import messages from "../../../../../messages/en.json";
import { ImportReport } from "./import-report";

const FIAT_ROW = {
  line: 6,
  raw: "69aa99505aa90cd45ec1509c,2026-03-06 09:07:28 UTC,Withdrawal,EUR,-333.2,Withdrawal to SEPA BANK ACCOUNT",
  reason: "unrecognisedAsset",
} as const;

const REASON_COPY = [
  ["unrecognisedColumns", "unrecognised columns"],
  ["missingAmount", "missing amount"],
  ["invalidDate", "unreadable date"],
  ["invalidAmount", "unreadable amount"],
  ["missingTransactionId", "missing transaction id"],
  ["unrecognisedType", "unrecognised transaction type"],
  ["unrecognisedCurrency", "currency does not match the export"],
] as const;

const renderReport = (reports = [makeDemoCsvImportReport()]) => {
  render(
    <NextIntlClientProvider locale="en" messages={messages}>
      <ImportReport reports={reports} />
    </NextIntlClientProvider>,
  );
};

const fileToggle = (name?: string): HTMLElement => {
  const toggles = screen.getAllByTestId("report-file-toggle");
  const match =
    name === undefined
      ? toggles[0]
      : toggles.find((toggle) => toggle.textContent?.includes(name));

  if (match === undefined) {
    throw new Error(`the report rendered no file toggle for ${name}`);
  }

  return match;
};

const expandFile = (name?: string): void => {
  fireEvent.click(fileToggle(name));
};

const expandSummary = (testId: string): void => {
  fireEvent.click(screen.getByTestId(testId));
};

const rowWithLine = (testId: string, line: number): HTMLElement => {
  const match = screen
    .getAllByTestId(testId)
    .find((element) => element.textContent?.includes(`Line ${line}`));

  if (match === undefined) {
    throw new Error(`the report rendered no ${testId} for line ${line}`);
  }

  return match;
};

const revealRaw = (row: HTMLElement): void => {
  fireEvent.click(within(row).getByTestId("report-row-raw-toggle"));
};

describe("ImportReport", () => {
  it("sums every file's figures into one summary line", () => {
    renderReport([
      makeDemoCsvImportReport({ fileName: "a.csv" }),
      makeDemoCsvImportReport({
        fileName: "b.csv",
        imported: 5,
        updated: 2,
        skipped: 1,
        duplicated: 3,
        unrecognisedRows: [{ line: 9, raw: "row-9", reason: "invalidAmount" }],
      }),
    ]);

    const summary = screen.getByTestId("report-summary");

    expect(summary).toHaveTextContent("417 imported");
    expect(summary).toHaveTextContent("10 updated");
    expect(summary).toHaveTextContent("4 duplicates");
    expect(screen.getByTestId("report-summary-unreadable")).toHaveTextContent(
      "3 rows couldn't be read",
    );
  });

  it("counts the out-of-scope rows apart from the rows that could not be read", () => {
    renderReport([
      makeDemoCsvImportReport({
        unrecognisedRows: [
          ...makeDemoCsvImportReport().unrecognisedRows,
          FIAT_ROW,
        ],
      }),
    ]);

    expect(screen.getByTestId("report-summary-unreadable")).toHaveTextContent(
      "2 rows couldn't be read",
    );
    expect(screen.getByTestId("report-summary-out-of-scope")).toHaveTextContent(
      "1 row skipped — no bitcoin in it",
    );
  });

  it("leads with the summary and starts with every file collapsed", () => {
    renderReport();

    expect(screen.getByTestId("report-summary")).toBeVisible();
    expect(fileToggle()).toHaveAttribute("aria-expanded", "false");
    expect(screen.queryByTestId("report-counts")).toBeNull();
    expect(screen.queryAllByTestId("report-unrecognised-row")).toHaveLength(0);
  });

  it("expands one file to its own counts and rows", () => {
    renderReport();

    expandFile();

    expect(fileToggle()).toHaveAttribute("aria-expanded", "true");
    expect(screen.getByTestId("report-counts")).toHaveTextContent("3 skipped");
    expect(screen.getByTestId("report-unrecognised")).toHaveTextContent(
      "2 rows couldn't be read",
    );
    expect(screen.queryAllByTestId("report-unrecognised-row")).toHaveLength(0);

    expandSummary("report-unrecognised");

    expect(screen.getAllByTestId("report-unrecognised-row")).toHaveLength(2);
  });

  it("reports the counts the parser returned", () => {
    renderReport();
    expandFile();

    expect(screen.getByTestId("report-counts")).toHaveTextContent(
      "412 imported",
    );
    expect(screen.getByTestId("report-counts")).toHaveTextContent("8 updated");
    expect(screen.getByTestId("report-counts")).toHaveTextContent("3 skipped");
    expect(screen.getByTestId("report-counts")).toHaveTextContent(
      "1 duplicate",
    );
  });

  it("shows every row that could not be read", () => {
    renderReport();
    expandFile();
    expandSummary("report-unrecognised");

    expect(screen.getByTestId("report-unrecognised")).toHaveTextContent(
      "2 rows couldn't be read",
    );
    expect(screen.getAllByTestId("report-unrecognised-row")).toHaveLength(2);
    expect(screen.getByText(/Line 57/)).toHaveTextContent("missing amount");
    expect(screen.getByText(/Line 118/)).toHaveTextContent("unreadable date");
  });

  it("keeps the raw row behind a disclosure that starts closed", () => {
    renderReport();
    expandFile();
    expandSummary("report-unrecognised");

    const row = rowWithLine("report-unrecognised-row", 57);

    expect(row).toHaveTextContent("Line 57");
    expect(row).toHaveTextContent("missing amount");
    expect(screen.queryByText("2024-02-11,,buy,0.0012")).toBeNull();

    revealRaw(row);

    expect(rowWithLine("report-unrecognised-row", 57)).toHaveTextContent(
      "missing amount",
    );
    expect(screen.getByText("2024-02-11,,buy,0.0012")).toBeInTheDocument();
  });

  it("shows the raw row so it can be found in the file", () => {
    renderReport();
    expandFile();
    expandSummary("report-unrecognised");
    revealRaw(rowWithLine("report-unrecognised-row", 57));

    expect(screen.getByText("2024-02-11,,buy,0.0012")).toBeInTheDocument();
  });

  it("reports one card per imported file", () => {
    renderReport([
      makeDemoCsvImportReport({ fileName: "a.csv" }),
      makeDemoCsvImportReport({
        fileName: "b.csv",
        unrecognisedRows: [],
      }),
    ]);

    expect(screen.getByText("a.csv")).toBeInTheDocument();
    expect(screen.getByText("b.csv")).toBeInTheDocument();
    expandFile("a.csv");
    expect(screen.queryAllByTestId("report-unrecognised")).toHaveLength(1);
  });

  it("renders a fiat row as skipped, outside the rows that couldn't be read", () => {
    renderReport([
      makeDemoCsvImportReport({
        unrecognisedRows: [
          ...makeDemoCsvImportReport().unrecognisedRows,
          FIAT_ROW,
        ],
      }),
    ]);
    expandFile();
    expandSummary("report-out-of-scope");
    expandSummary("report-unrecognised");

    expect(screen.getByTestId("report-out-of-scope")).toHaveTextContent(
      "1 row skipped — no bitcoin in it",
    );
    expect(screen.getByTestId("report-unrecognised")).toHaveTextContent(
      "2 rows couldn't be read",
    );
    expect(screen.getAllByTestId("report-out-of-scope-row")).toHaveLength(1);
    expect(screen.getAllByTestId("report-unrecognised-row")).toHaveLength(2);
    expect(screen.getByText(/Line 6/)).toHaveTextContent(
      "asset is not bitcoin",
    );
    revealRaw(rowWithLine("report-out-of-scope-row", 6));
    expect(screen.getByText(FIAT_ROW.raw)).toBeInTheDocument();
  });

  it("keeps a declined bitcoin row under couldn't be read", () => {
    renderReport([
      makeDemoCsvImportReport({
        imported: 0,
        updated: 0,
        skipped: 0,
        duplicated: 0,
        unrecognisedRows: [
          { line: 3, raw: "row-3", reason: "unrecognisedType" },
          { line: 4, raw: "row-4", reason: "unrecognisedCurrency" },
          { line: 5, raw: "row-5", reason: "invalidDate" },
          { line: 7, raw: "row-7", reason: "invalidAmount" },
          { line: 8, raw: "row-8", reason: "missingAmount" },
          { line: 9, raw: "row-9", reason: "missingTransactionId" },
        ],
      }),
    ]);
    expandFile();
    expandSummary("report-unrecognised");

    expect(screen.getByTestId("report-unrecognised")).toHaveTextContent(
      "6 rows couldn't be read",
    );
    expect(screen.getAllByTestId("report-unrecognised-row")).toHaveLength(6);
    expect(screen.queryByTestId("report-out-of-scope")).toBeNull();
  });

  it("renders no skipped headline when no row is out of scope", () => {
    renderReport();
    expandFile();

    expect(screen.queryByTestId("report-out-of-scope")).toBeNull();
    expect(screen.queryByTestId("report-summary-out-of-scope")).toBeNull();
    expect(screen.queryAllByTestId("report-out-of-scope-row")).toHaveLength(0);
    expect(screen.getByTestId("report-counts").textContent).toBe(
      "412 imported8 updated3 skipped1 duplicate",
    );
  });

  it("renders the out-of-scope rows it holds", () => {
    renderReport([
      makeDemoCsvImportReport({
        unrecognisedRows: [FIAT_ROW],
      }),
    ]);
    expandFile();
    expandSummary("report-out-of-scope");

    expect(screen.getByTestId("report-out-of-scope")).toHaveTextContent(
      "1 row skipped — no bitcoin in it",
    );
    expect(screen.getAllByTestId("report-out-of-scope-row")).toHaveLength(1);
    expect(screen.queryByTestId("report-unrecognised")).toBeNull();
  });

  it("says a row was skipped without reusing the skipped count", () => {
    renderReport([
      makeDemoCsvImportReport({
        unrecognisedRows: [
          ...makeDemoCsvImportReport().unrecognisedRows,
          FIAT_ROW,
        ],
      }),
    ]);
    expandFile();

    expect(screen.getByTestId("report-counts").textContent).toBe(
      "412 imported8 updated3 skipped1 duplicate",
    );
    expect(screen.getByTestId("report-out-of-scope").textContent).toBe(
      "1 row skipped — no bitcoin in it",
    );
  });

  it("renders a row from either class through the same markup", () => {
    renderReport([
      makeDemoCsvImportReport({
        unrecognisedRows: [
          ...makeDemoCsvImportReport().unrecognisedRows,
          FIAT_ROW,
        ],
      }),
    ]);
    expandFile();
    expandSummary("report-out-of-scope");
    expandSummary("report-unrecognised");

    const outOfScope = rowWithLine("report-out-of-scope-row", 6);
    const notRead = rowWithLine("report-unrecognised-row", 57);

    expect(
      within(outOfScope).getByTestId("report-row-raw-toggle"),
    ).toHaveTextContent("Raw row");
    expect(
      within(notRead).getByTestId("report-row-raw-toggle"),
    ).toHaveTextContent("Raw row");
    revealRaw(outOfScope);
    expect(within(outOfScope).getByText(FIAT_ROW.raw)).toBeInTheDocument();
  });

  it("keeps a message of its own for every reason", () => {
    renderReport([
      makeDemoCsvImportReport({
        imported: 0,
        updated: 0,
        skipped: 0,
        duplicated: 0,
        unrecognisedRows: [
          FIAT_ROW,
          ...REASON_COPY.map(([reason], index) => ({
            line: index + 1,
            raw: `row-${reason}`,
            reason,
          })),
        ],
      }),
    ]);
    expandFile();
    expandSummary("report-out-of-scope");
    expandSummary("report-unrecognised");

    expect(
      screen.getAllByTestId("report-out-of-scope-row")[0]?.textContent,
    ).toContain("Line 6 · asset is not bitcoin");

    const notRead = screen.getAllByTestId("report-unrecognised-row");

    expect(notRead).toHaveLength(REASON_COPY.length);

    for (const [index, [, copy]] of REASON_COPY.entries()) {
      expect(notRead[index]?.textContent).toContain(
        `Line ${index + 1} · ${copy}`,
      );
    }
  });
});
