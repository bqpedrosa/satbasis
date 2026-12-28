import type { Source } from "@satbasis/core";
import {
  COINBASE_CSV_EXPORT,
  COINBASE_CSV_OTHER_ASSET,
  makeDemoSource,
} from "@satbasis/core/fixtures";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen } from "@testing-library/react";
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
import { failSecondFile } from "../../../../test/csv-import-failures";
import { makeUtxo, seedWallet } from "../../../../test/wallet-fixtures";
import { CoinbaseCsvForm } from "./coinbase-csv-form";

const renderForm = (onDone = vi.fn(), boundAccount?: Source) => {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });

  render(
    <NextIntlClientProvider locale="en" messages={messages}>
      <QueryClientProvider client={queryClient}>
        {boundAccount === undefined ? (
          <CoinbaseCsvForm onDone={onDone} />
        ) : (
          <CoinbaseCsvForm boundAccount={boundAccount} />
        )}
      </QueryClientProvider>
    </NextIntlClientProvider>,
  );

  return { onDone, queryClient };
};

const boundCoinbase = (id: string): Source =>
  makeDemoSource({
    id,
    kind: "coinbase",
    label: "Coinbase main",
  });

const statement = (name = "coinbase-transactions.csv"): File =>
  new File([COINBASE_CSV_EXPORT], name, { type: "text/csv" });

const addFile = (file: File = statement()): void => {
  fireEvent.change(screen.getByTestId("sources-csv-input"), {
    target: { files: [file] },
  });
};

const submit = (): void => {
  const form = screen.getByTestId("coinbase-csv-submit").closest("form");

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

describe("CoinbaseCsvForm", () => {
  it("asks for a label because no coinbase account exists yet", async () => {
    renderForm();

    expect(await screen.findByTestId("source-label-input")).toBeVisible();
    expect(
      screen.queryByTestId("coinbase-account-select"),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByTestId("strike-account-select"),
    ).not.toBeInTheDocument();
  });

  it("offers an existing coinbase account and hides the label field", async () => {
    await upsertSources([
      makeDemoSource({
        id: "src_coinbase",
        kind: "coinbase",
        label: "Coinbase main",
      }),
    ]);
    renderForm();

    expect(await screen.findByTestId("coinbase-account-select")).toBeVisible();
    expect(screen.queryByTestId("source-label-input")).not.toBeInTheDocument();
    expect(
      screen.queryByTestId("strike-account-select"),
    ).not.toBeInTheDocument();
  });

  it("requires a label before creating the account", async () => {
    renderForm();

    addFile();
    submit();

    expect(
      await screen.findByText("Give this source a label."),
    ).toBeInTheDocument();
  });

  it("keeps the submit disabled until a file is chosen", async () => {
    renderForm();

    await screen.findByTestId("source-label-input");

    expect(screen.getByTestId("coinbase-csv-submit")).toBeDisabled();

    addFile();

    expect(screen.getByTestId("coinbase-csv-submit")).toBeEnabled();
  });

  it("imports into a new coinbase account and reports the rows", async () => {
    const { onDone } = renderForm();

    fireEvent.change(await screen.findByTestId("source-label-input"), {
      target: { value: "Coinbase main" },
    });
    addFile();
    submit();

    expect(await screen.findByTestId("sources-import-report")).toBeVisible();
    expandReport();
    expect(screen.getByTestId("report-counts")).toHaveTextContent("5 imported");
    expect(
      screen.queryByTestId("report-unrecognised-row"),
    ).not.toBeInTheDocument();

    fireEvent.click(screen.getByTestId("coinbase-csv-done"));

    expect(onDone).toHaveBeenCalledOnce();

    const sources = await listSources();

    expect(sources).toHaveLength(4);
    expect(
      sources.find((source) => source.label === "Coinbase main")?.kind,
    ).toBe("coinbase");
  });

  it("names the asset reason a Coinbase row can be refused for", async () => {
    renderForm();

    fireEvent.change(await screen.findByTestId("source-label-input"), {
      target: { value: "Coinbase mixed" },
    });
    addFile(
      new File([COINBASE_CSV_OTHER_ASSET], "mixed.csv", {
        type: "text/csv",
      }),
    );
    submit();

    await screen.findByTestId("sources-import-report");
    expandReport();
    fireEvent.click(screen.getByTestId("report-out-of-scope"));

    expect(
      await screen.findByTestId("report-out-of-scope-row"),
    ).toHaveTextContent("asset is not bitcoin");
  });

  it("shows the coinbase refusal beside the report", async () => {
    failSecondFile();
    renderForm();

    fireEvent.change(await screen.findByTestId("source-label-input"), {
      target: { value: "Coinbase main" },
    });
    addFile(statement("a.csv"));
    addFile(statement("b.csv"));
    submit();

    const refusal = await screen.findByTestId("coinbase-csv-partial-error");

    expect(refusal).toHaveTextContent("Coinbase main");
    expect(refusal).toHaveTextContent("1 file was not imported: b.csv");
    expect(screen.getByTestId("sources-import-report")).toBeVisible();
    expect(
      screen.queryByTestId("coinbase-csv-write-error"),
    ).not.toBeInTheDocument();
  });

  it("surfaces a failed receipts pass with the coinbase copy", async () => {
    await seedWallet("src_cold", [
      makeUtxo("src_cold", "ab".repeat(32), 0, {
        blockTime: Date.UTC(2024, 1, 5, 12, 0, 0),
        valueSats: 50_000,
      }),
    ]);
    vi.spyOn(db.events, "put").mockRejectedValueOnce(
      new Error("quota exceeded"),
    );

    try {
      renderForm();

      fireEvent.change(await screen.findByTestId("source-label-input"), {
        target: { value: "Coinbase main" },
      });
      addFile();
      submit();

      expect(
        await screen.findByTestId("coinbase-csv-receipts-error"),
      ).toHaveTextContent("Cold storage");
      expect(screen.getByTestId("sources-import-report")).toBeVisible();
      expect(
        screen.queryByTestId("coinbase-csv-write-error"),
      ).not.toBeInTheDocument();
      expect(
        (await ledgerRepository.listEvents()).filter((event) =>
          event.externalId?.startsWith("cb-"),
        ),
      ).toHaveLength(5);
    } finally {
      await clearChainState();
    }
  });

  it("imports into the bound account without an account picker or label field, even when another coinbase account exists", async () => {
    const bound = boundCoinbase("src_coinbase_bound_import");
    await upsertSources([
      bound,
      makeDemoSource({
        id: "src_coinbase_other",
        kind: "coinbase",
        label: "Coinbase other",
      }),
    ]);
    const { queryClient } = renderForm(vi.fn(), bound);
    const invalidate = vi.spyOn(queryClient, "invalidateQueries");

    expect(
      screen.queryByTestId("coinbase-account-select"),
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
    ).toHaveLength(5);
    expect(
      await statementRepository.listStatementsForSource(bound.id),
    ).toHaveLength(1);
    expect(invalidate).toHaveBeenCalledWith({
      queryKey: QUERY_KEYS.statements.all,
    });

    fireEvent.click(screen.getByTestId("coinbase-csv-done"));

    expect(
      screen.queryByTestId("sources-import-report"),
    ).not.toBeInTheDocument();
    expect(screen.getByTestId("sources-csv-input")).toBeInTheDocument();
  });

  it("shows the bound partial refusal beside the report and keeps the bound account", async () => {
    failSecondFile();
    const bound = boundCoinbase("src_coinbase_bound_partial");
    await upsertSources([bound]);
    renderForm(vi.fn(), bound);

    addFile(statement("a.csv"));
    addFile(statement("b.csv"));
    submit();

    const refusal = await screen.findByTestId("coinbase-csv-partial-error");

    expect(refusal).toHaveTextContent("Coinbase main");
    expect(refusal).toHaveTextContent("1 file was not imported: b.csv");
    expect(screen.getByTestId("sources-import-report")).toBeVisible();
    expect(
      (await statementRepository.listStatementsForSource(bound.id)).map(
        (record) => record.fileName,
      ),
    ).toEqual(["a.csv"]);
    expect(
      (await listSources()).find((source) => source.id === bound.id)?.label,
    ).toBe("Coinbase main");
  });
});
