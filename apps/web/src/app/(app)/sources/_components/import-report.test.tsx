import { render, screen } from "@testing-library/react";
import { makeDemoCsvImportReport } from "@zk-sats/core/fixtures";
import { NextIntlClientProvider } from "next-intl";
import { describe, expect, it } from "vitest";
import messages from "../../../../../messages/en.json";
import { ImportReport } from "./import-report";

const renderReport = (reports = [makeDemoCsvImportReport()]) => {
  render(
    <NextIntlClientProvider locale="en" messages={messages}>
      <ImportReport reports={reports} />
    </NextIntlClientProvider>,
  );
};

describe("ImportReport", () => {
  it("reports the counts the parser returned", () => {
    renderReport();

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

    expect(screen.getByTestId("report-unrecognised")).toHaveTextContent(
      "2 rows couldn't be read",
    );
    expect(screen.getAllByTestId("report-unrecognised-row")).toHaveLength(2);
    expect(screen.getByText(/Line 57/)).toHaveTextContent("missing amount");
    expect(screen.getByText(/Line 118/)).toHaveTextContent("unreadable date");
  });

  it("shows the raw row so it can be found in the file", () => {
    renderReport();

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
    expect(screen.queryAllByTestId("report-unrecognised")).toHaveLength(1);
  });
});
