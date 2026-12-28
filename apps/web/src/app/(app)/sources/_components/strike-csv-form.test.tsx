import type { Source } from "@satbasis/core";
import { makeDemoSource, STRIKE_CSV_STATEMENT } from "@satbasis/core/fixtures";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { afterEach, describe, expect, it, vi } from "vitest";
import { QUERY_KEYS } from "@/lib";
import {
  clearChainState,
  ledgerRepository,
  listSources,
  statementRepository,
  upsertSources,
} from "@/lib/db";
import { db } from "@/lib/db/client";
import messages from "../../../../../messages/en.json";
import {
  failSecondFile,
  rejectsOnRead,
} from "../../../../test/csv-import-failures";
import { makeUtxo, seedWallet } from "../../../../test/wallet-fixtures";
import { StrikeCsvForm } from "./strike-csv-form";

const renderForm = (onDone = vi.fn(), boundAccount?: Source) => {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });

  render(
    <NextIntlClientProvider locale="en" messages={messages}>
      <QueryClientProvider client={queryClient}>
        {boundAccount === undefined ? (
          <StrikeCsvForm onDone={onDone} />
        ) : (
          <StrikeCsvForm boundAccount={boundAccount} />
        )}
      </QueryClientProvider>
    </NextIntlClientProvider>,
  );

  return { onDone, queryClient };
};

const boundStrike = (id: string): Source =>
  makeDemoSource({
    id,
    kind: "strike",
    label: "Strike bound",
  });

const statement = (name = "statement.csv"): File =>
  new File([STRIKE_CSV_STATEMENT], name, { type: "text/csv" });

const unreadable = (name = "unreadable.csv"): File =>
  rejectsOnRead(statement(name));

const chooseNewAccount = async (): Promise<void> => {
  fireEvent.click(await screen.findByTestId("strike-account-select"));
  const option = await screen.findByRole("option", { name: "New account" });

  fireEvent.pointerDown(option, { pointerType: "mouse", button: 0 });
  fireEvent.click(option);
};

const addFile = (file: File = statement()): void => {
  fireEvent.change(screen.getByTestId("sources-csv-input"), {
    target: { files: [file] },
  });
};

const submit = (): void => {
  const form = screen.getByTestId("strike-csv-submit").closest("form");

  if (form === null) {
    throw new Error("the submit button is not inside a form");
  }

  fireEvent.submit(form);
};

const expandReport = (): void => {
  fireEvent.click(screen.getByTestId("report-file-toggle"));
};

afterEach(() => {
  vi.restoreAllMocks();
});

describe("StrikeCsvForm", () => {
  it("defaults to the existing account and hides the label field", async () => {
    renderForm();

    await waitFor(() => {
      expect(screen.getByTestId("strike-account-select")).toHaveTextContent(
        "Strike",
      );
    });

    expect(screen.queryByTestId("source-label-input")).not.toBeInTheDocument();
  });

  it("asks for a label when the statement creates an account", async () => {
    renderForm();

    await chooseNewAccount();
    addFile();
    submit();

    expect(screen.getByText("Give this source a label.")).toBeInTheDocument();
    expect(screen.getByTestId("strike-csv-submit")).toBeEnabled();
  });

  it("keeps the submit disabled until a file is chosen", async () => {
    renderForm();

    await screen.findByTestId("strike-account-select");

    expect(screen.getByTestId("strike-csv-submit")).toBeDisabled();

    addFile();

    expect(screen.getByTestId("strike-csv-submit")).toBeEnabled();
  });

  it("imports into the selected account and reports the rows", async () => {
    const { onDone } = renderForm();

    await screen.findByTestId("strike-account-select");
    addFile();
    submit();

    expect(await screen.findByTestId("sources-import-report")).toBeVisible();
    expandReport();
    expect(screen.getByTestId("report-counts")).toHaveTextContent("5 imported");

    fireEvent.click(screen.getByTestId("strike-csv-done"));

    expect(onDone).toHaveBeenCalledOnce();
    expect(await listSources()).toHaveLength(3);
  });

  it("adds each file once and removes a chosen file", async () => {
    renderForm();

    await screen.findByTestId("strike-account-select");
    addFile(statement("same.csv"));
    addFile(statement("same.csv"));

    expect(screen.getByTestId("sources-csv-count")).toHaveTextContent(
      "1 file ready",
    );

    fireEvent.click(screen.getByRole("button", { name: "Remove same.csv" }));

    expect(screen.queryByTestId("sources-csv-count")).not.toBeInTheDocument();
  });

  it("refuses a label another account already uses", async () => {
    renderForm();

    await chooseNewAccount();
    fireEvent.change(screen.getByTestId("source-label-input"), {
      target: { value: "  strike " },
    });
    addFile();
    submit();

    expect(
      await screen.findByText(
        "A source labelled Strike already exists. Add to that account or choose another label.",
      ),
    ).toBeInTheDocument();
    expect(await listSources()).toHaveLength(3);
  });

  it("surfaces a storage failure at the import control", async () => {
    vi.spyOn(ledgerRepository, "upsertEvents").mockRejectedValueOnce(
      new Error("quota exceeded"),
    );
    renderForm();

    await screen.findByTestId("strike-account-select");
    addFile();
    submit();

    expect(
      await screen.findByTestId("strike-csv-write-error"),
    ).toHaveTextContent("Couldn't save that change in this browser.");
  });

  it("returns the import control to idle when a file cannot be read", async () => {
    renderForm();

    await screen.findByTestId("strike-account-select");
    addFile(unreadable());
    submit();

    expect(
      await screen.findByTestId("strike-csv-write-error"),
    ).toBeInTheDocument();
    expect(screen.getByTestId("strike-csv-submit")).toHaveTextContent(
      "Import files",
    );
    expect(screen.getByTestId("strike-csv-submit")).toBeEnabled();
  });

  it("shows the landed report beside the partial refusal", async () => {
    failSecondFile();
    renderForm();

    await screen.findByTestId("strike-account-select");
    addFile(statement("a.csv"));
    addFile(statement("b.csv"));
    submit();

    const refusal = await screen.findByTestId("strike-csv-partial-error");

    expect(refusal).toHaveTextContent("Strike");
    expect(refusal).toHaveTextContent("a.csv");
    expect(refusal).toHaveTextContent("1 file was not imported: b.csv");
    expect(screen.getByTestId("sources-import-report")).toBeVisible();
    expect(
      screen.queryByTestId("strike-csv-write-error"),
    ).not.toBeInTheDocument();
  });

  it("says nothing is left to import when only the stamp write failed", async () => {
    vi.spyOn(db.sources, "update").mockRejectedValueOnce(
      new Error("quota exceeded"),
    );
    renderForm();

    await screen.findByTestId("strike-account-select");
    addFile();
    submit();

    expect(
      await screen.findByTestId("strike-csv-partial-error"),
    ).toHaveTextContent("Nothing is left to import.");
    expect(screen.getByTestId("sources-import-report")).toBeVisible();
  });

  it("surfaces a failed receipts pass beside the import report", async () => {
    await seedWallet("src_cold", [
      makeUtxo("src_cold", "ab".repeat(32), 0, {
        blockTime: Date.UTC(2026, 8, 14, 15, 14, 35),
        valueSats: 1_487_199,
      }),
    ]);
    vi.spyOn(db.events, "put").mockRejectedValueOnce(
      new Error("quota exceeded"),
    );

    try {
      renderForm();

      await screen.findByTestId("strike-account-select");
      addFile();
      submit();

      expect(
        await screen.findByTestId("strike-csv-receipts-error"),
      ).toHaveTextContent("Cold storage");
      expect(screen.getByTestId("sources-import-report")).toBeVisible();
      expect(
        screen.queryByTestId("strike-csv-write-error"),
      ).not.toBeInTheDocument();
    } finally {
      await clearChainState();
    }
  });

  it("imports into the bound account without an account picker or label field, even when another strike account exists", async () => {
    await ledgerRepository.clear();
    await db.deposits.clear();
    const bound = boundStrike("src_strike_bound_import");
    await upsertSources([
      bound,
      makeDemoSource({
        id: "src_strike_other",
        kind: "strike",
        label: "Strike other",
      }),
    ]);
    const { queryClient } = renderForm(vi.fn(), bound);
    const invalidate = vi.spyOn(queryClient, "invalidateQueries");

    expect(
      screen.queryByTestId("strike-account-select"),
    ).not.toBeInTheDocument();
    expect(screen.queryByTestId("source-label-input")).not.toBeInTheDocument();

    addFile();
    submit();

    expect(await screen.findByTestId("sources-import-report")).toBeVisible();
    expandReport();
    expect(screen.getByTestId("report-counts")).toHaveTextContent("5 imported");
    expect(await listSources()).toHaveLength(5);
    expect(
      (await ledgerRepository.listEvents()).filter(
        (event) => event.sourceId === bound.id,
      ),
    ).toHaveLength(4);
    expect(
      await statementRepository.listStatementsForSource(bound.id),
    ).toHaveLength(1);
    expect(invalidate).toHaveBeenCalledWith({
      queryKey: QUERY_KEYS.statements.all,
    });

    fireEvent.click(screen.getByTestId("strike-csv-done"));

    expect(
      screen.queryByTestId("sources-import-report"),
    ).not.toBeInTheDocument();
    expect(screen.getByTestId("sources-csv-input")).toBeInTheDocument();
  });

  it("keeps the bound account and stores nothing when a bound import is refused for storage", async () => {
    vi.spyOn(ledgerRepository, "upsertEvents").mockRejectedValueOnce(
      new Error("quota exceeded"),
    );
    const bound = boundStrike("src_strike_bound_storage");
    await upsertSources([bound]);
    const { queryClient } = renderForm(vi.fn(), bound);
    const invalidate = vi.spyOn(queryClient, "invalidateQueries");

    addFile();
    submit();

    expect(
      await screen.findByTestId("strike-csv-write-error"),
    ).toHaveTextContent("Couldn't save that change in this browser.");
    expect(
      (await listSources()).find((source) => source.id === bound.id)?.label,
    ).toBe("Strike bound");
    expect(
      await statementRepository.listStatementsForSource(bound.id),
    ).toHaveLength(0);
    expect(invalidate).not.toHaveBeenCalledWith({
      queryKey: QUERY_KEYS.statements.all,
    });
  });

  it("shows the bound partial refusal beside the report and keeps the landed file", async () => {
    failSecondFile();
    const bound = boundStrike("src_strike_bound_partial");
    await upsertSources([bound]);
    renderForm(vi.fn(), bound);

    addFile(statement("a.csv"));
    addFile(statement("b.csv"));
    submit();

    const refusal = await screen.findByTestId("strike-csv-partial-error");

    expect(refusal).toHaveTextContent("Strike bound");
    expect(refusal).toHaveTextContent("1 file was not imported: b.csv");
    expect(screen.getByTestId("sources-import-report")).toBeVisible();
    expect(
      (await statementRepository.listStatementsForSource(bound.id)).map(
        (record) => record.fileName,
      ),
    ).toEqual(["a.csv"]);
    expect(
      (await listSources()).find((source) => source.id === bound.id)?.label,
    ).toBe("Strike bound");
  });
});
