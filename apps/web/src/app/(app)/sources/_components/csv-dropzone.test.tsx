import { fireEvent, render, screen } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { describe, expect, it, vi } from "vitest";
import messages from "../../../../../messages/en.json";
import { CsvDropzone } from "./csv-dropzone";

const renderDropzone = (
  files: File[] = [],
  copyPrefix: "strikeCsv" | "coinbaseCsv" = "strikeCsv",
  onAddFiles = vi.fn(),
  onRemoveFile = vi.fn(),
) => {
  render(
    <NextIntlClientProvider locale="en" messages={messages}>
      <CsvDropzone
        copyPrefix={copyPrefix}
        files={files}
        onAddFiles={onAddFiles}
        onRemoveFile={onRemoveFile}
      />
    </NextIntlClientProvider>,
  );

  return { onAddFiles, onRemoveFile };
};

const csvFile = (name: string) =>
  new File(["timestamp,amount"], name, { type: "text/csv" });

describe("CsvDropzone", () => {
  it("pairs the dropzone with a real file input", () => {
    renderDropzone();

    const input = screen.getByTestId("sources-csv-input");

    expect(input).toHaveAttribute("type", "file");
    expect(input).toHaveAttribute("multiple");
    expect(input).toHaveAttribute("accept", ".csv,text/csv");
  });

  it("keeps the file input focusable and in the tab order", () => {
    renderDropzone();

    const input = screen.getByTestId("sources-csv-input");

    expect(input).toBeEnabled();
    expect(input).not.toHaveAttribute("hidden");
    expect(input.tabIndex).toBe(0);

    input.focus();

    expect(document.activeElement).toBe(input);
  });

  it("resolves the coinbase intake's own copy namespace", () => {
    const file = csvFile("a.csv");
    renderDropzone([file], "coinbaseCsv");

    expect(
      screen.getByText("Drop CSV files here, or choose files"),
    ).toBeVisible();
    expect(screen.getByTestId("sources-csv-count")).toHaveTextContent(
      "1 file ready",
    );
    expect(screen.getByRole("button", { name: "Remove a.csv" })).toBeVisible();
  });

  it("associates the dropzone text with the input", () => {
    renderDropzone();

    const input = screen.getByTestId("sources-csv-input");

    expect(
      screen.getByText("Drop CSV files here, or choose files"),
    ).toHaveAttribute("for", input.id);
  });

  it("reports every chosen file", () => {
    const { onAddFiles } = renderDropzone();
    const files = [csvFile("a.csv"), csvFile("b.csv")];

    fireEvent.change(screen.getByTestId("sources-csv-input"), {
      target: { files },
    });

    expect(onAddFiles).toHaveBeenCalledWith(files);
  });

  it("lists the chosen files and removes them by name", () => {
    const first = csvFile("a.csv");
    const { onRemoveFile } = renderDropzone([first, csvFile("b.csv")]);

    expect(screen.getByTestId("sources-csv-count")).toHaveTextContent(
      "2 files ready",
    );

    fireEvent.click(screen.getByRole("button", { name: "Remove a.csv" }));

    expect(onRemoveFile).toHaveBeenCalledWith(first);
  });
});
