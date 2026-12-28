import type { CsvImportUnrecognisedRow } from "@satbasis/core";
import { fireEvent, render, screen, within } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { describe, expect, it } from "vitest";
import messages from "../../../../../messages/en.json";
import { UnrecognisedRowGroups } from "./unrecognised-rows";

const ROWS: readonly CsvImportUnrecognisedRow[] = [
  { line: 2, raw: "usd-row", reason: "unrecognisedAsset" },
  { line: 3, raw: "eur-row", reason: "unrecognisedAsset" },
  { line: 5, raw: "bad-amount-row", reason: "invalidAmount" },
  { line: 6, raw: "missing-amount-row", reason: "missingAmount" },
  { line: 7, raw: "bad-date-row", reason: "invalidDate" },
];

const renderGroups = (rows: readonly CsvImportUnrecognisedRow[]) =>
  render(
    <NextIntlClientProvider locale="en" messages={messages}>
      <UnrecognisedRowGroups rows={rows} testIdPrefix="report" />
    </NextIntlClientProvider>,
  );

describe("UnrecognisedRowGroups", () => {
  it("summarises collapsed rows by row class (outOfScope, notRead) with a count and no per-row cards", () => {
    renderGroups(ROWS);

    const outOfScope = screen.getByTestId("report-out-of-scope");
    const unrecognised = screen.getByTestId("report-unrecognised");

    expect(outOfScope.tagName).toBe("BUTTON");
    expect(outOfScope).toHaveAttribute("aria-expanded", "false");
    expect(outOfScope).toHaveTextContent("2 rows skipped — no bitcoin in them");
    expect(outOfScope.className).toContain("text-muted-foreground");
    expect(unrecognised).toHaveAttribute("aria-expanded", "false");
    expect(unrecognised).toHaveTextContent("3 rows couldn't be read");
    expect(unrecognised.className).toContain("text-destructive");
    expect(screen.queryAllByTestId("report-out-of-scope-row")).toHaveLength(0);
    expect(screen.queryAllByTestId("report-unrecognised-row")).toHaveLength(0);
    expect(screen.queryByText(/Line 2/)).toBeNull();
    expect(screen.queryByText(/Line 5/)).toBeNull();
  });

  it("expanding a summary reveals compact rows and the raw row still toggles per line", () => {
    renderGroups(ROWS);

    fireEvent.click(screen.getByTestId("report-unrecognised"));

    expect(screen.getByTestId("report-unrecognised")).toHaveAttribute(
      "aria-expanded",
      "true",
    );
    expect(screen.getByTestId("report-out-of-scope")).toHaveAttribute(
      "aria-expanded",
      "false",
    );
    expect(screen.queryAllByTestId("report-out-of-scope-row")).toHaveLength(0);

    const rows = screen.getAllByTestId("report-unrecognised-row");

    expect(rows).toHaveLength(3);
    expect(rows[0]).toHaveTextContent("Line 5 · unreadable amount");
    expect(rows[1]).toHaveTextContent("Line 6 · missing amount");
    expect(rows[2]).toHaveTextContent("Line 7 · unreadable date");
    for (const row of rows) {
      expect(row.className).not.toContain("border");
      expect(within(row).getByTestId("report-row-raw-toggle")).toHaveAttribute(
        "aria-expanded",
        "false",
      );
    }
    expect(screen.queryByText("bad-amount-row")).toBeNull();

    const first = rows[0] as HTMLElement;
    fireEvent.click(within(first).getByTestId("report-row-raw-toggle"));

    expect(within(first).getByText("bad-amount-row")).toBeInTheDocument();
    expect(within(first).getByTestId("report-row-raw-toggle")).toHaveAttribute(
      "aria-expanded",
      "true",
    );
    expect(screen.queryByText("missing-amount-row")).toBeNull();
    expect(screen.queryByText("bad-date-row")).toBeNull();

    fireEvent.click(screen.getByTestId("report-out-of-scope"));

    const outOfScopeRows = screen.getAllByTestId("report-out-of-scope-row");

    expect(outOfScopeRows).toHaveLength(2);
    expect(outOfScopeRows[0]).toHaveTextContent(
      "Line 2 · asset is not bitcoin",
    );
    expect(outOfScopeRows[1]).toHaveTextContent(
      "Line 3 · asset is not bitcoin",
    );
  });

  it("renders no summary line for an empty class or for no rows at all", () => {
    const { unmount } = renderGroups([
      { line: 5, raw: "bad-amount-row", reason: "invalidAmount" },
    ]);

    expect(screen.queryByTestId("report-out-of-scope")).toBeNull();
    expect(screen.getByTestId("report-unrecognised")).toHaveTextContent(
      "1 row couldn't be read",
    );

    unmount();
    const { container } = renderGroups([]);

    expect(container.querySelectorAll("button")).toHaveLength(0);
    expect(screen.queryByTestId("report-unrecognised")).toBeNull();
    expect(screen.queryByTestId("report-out-of-scope")).toBeNull();
  });
});
