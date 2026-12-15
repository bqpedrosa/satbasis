import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import type { Source, StatementRecord } from "@zk-sats/core";
import {
  COINBASE_CSV_EXPORT,
  STRIKE_CSV_STATEMENT,
} from "@zk-sats/core/fixtures";
import { NextIntlClientProvider } from "next-intl";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  clearSources,
  clearStatements,
  ledgerRepository,
  listSources,
  saveStatements,
  statementRepository,
  upsertSources,
} from "@/lib/db";
import messages from "../../../../../messages/en.json";
import {
  makeAcquisitionEvent,
  makeSource,
  makeStatementRecord,
} from "../../../../test/backup-fixtures";
import { failSecondFile } from "../../../../test/csv-import-failures";
import { SourceDetailsDrawer } from "./source-details-drawer";
import { SourcesScreen } from "./sources-screen";

const makeStrikeSource = (overrides: Partial<Source> = {}): Source =>
  makeSource({
    id: "src_strike",
    kind: "strike",
    label: "Strike",
    ...overrides,
  });

const renderDrawer = (source: Source = makeStrikeSource()) =>
  render(
    <NextIntlClientProvider locale="en" messages={messages}>
      <QueryClientProvider
        client={
          new QueryClient({ defaultOptions: { queries: { retry: false } } })
        }
      >
        <SourceDetailsDrawer source={source} onOpenChange={() => {}} />
      </QueryClientProvider>
    </NextIntlClientProvider>,
  );

const renderWalletDrawer = async () => {
  const wallet = makeSource({
    id: "src_cold",
    kind: "wallet",
    label: "Cold",
  });
  await upsertSources([wallet]);
  return renderDrawer(wallet);
};

const renderScreen = () =>
  render(
    <NextIntlClientProvider locale="en" messages={messages}>
      <QueryClientProvider
        client={
          new QueryClient({ defaultOptions: { queries: { retry: false } } })
        }
      >
        <SourcesScreen />
      </QueryClientProvider>
    </NextIntlClientProvider>,
  );

const expandSummary = (testId: string): void => {
  fireEvent.click(screen.getByTestId(testId));
};

const chooseFile = (file: File): void => {
  fireEvent.change(screen.getByTestId("sources-csv-input"), {
    target: { files: [file] },
  });
};

const submitBoundForm = (submitTestId: string): void => {
  const form = screen.getByTestId(submitTestId).closest("form");

  if (form === null) {
    throw new Error("the submit button is not inside a form");
  }

  fireEvent.submit(form);
};

const strikeFile = (name = "statement.csv"): File =>
  new File([STRIKE_CSV_STATEMENT], name, { type: "text/csv" });

const coinbaseFile = (name = "coinbase-transactions.csv"): File =>
  new File([COINBASE_CSV_EXPORT], name, { type: "text/csv" });

beforeEach(async () => {
  await clearStatements();
  await ledgerRepository.clear();
  await upsertSources([makeStrikeSource()]);
});

afterEach(async () => {
  vi.restoreAllMocks();
  await clearStatements();
  await ledgerRepository.clear();
});

describe("SourceDetailsDrawer", () => {
  it("names the rows a file could not read apart from the entries the account holds today", async () => {
    await ledgerRepository.upsertEvents([
      makeAcquisitionEvent({ id: "evt_a", sourceId: "src_strike" }),
      makeAcquisitionEvent({ id: "evt_b", sourceId: "src_strike" }),
      makeAcquisitionEvent({ id: "evt_other", sourceId: "src_wallet" }),
    ]);
    await saveStatements([
      makeStatementRecord({
        importedAt: Date.UTC(2026, 8, 30, 12),
        period: {
          from: Date.UTC(2026, 8, 1, 9, 15, 20),
          to: Date.UTC(2026, 8, 14, 15, 14, 35),
        },
        unrecognisedRows: [
          { line: 9, raw: "transfer,row", reason: "unrecognisedType" },
          { line: 12, raw: "dogecoin,row", reason: "unrecognisedAsset" },
        ],
      }),
    ]);

    renderDrawer();

    await waitFor(
      () => {
        expect(screen.getByTestId("statements-record")).toBeInTheDocument();
      },
      { timeout: 3_000 },
    );

    expect(screen.getByTestId("statements-entries")).toHaveTextContent("2");
    expect(
      within(screen.getByTestId("statements-record")).getByTestId(
        "statements-record-file",
      ),
    ).toHaveTextContent("strike-2025-09.csv");
    expect(screen.getByTestId("statements-record-format")).toHaveTextContent(
      "Strike statement",
    );
    expect(screen.getByTestId("statements-record-period")).toHaveTextContent(
      "Rows from Sep 1, 2026 to Sep 14, 2026",
    );
    expect(screen.getByTestId("statements-record-imported")).toHaveTextContent(
      "Landed Sep 30, 2026",
    );
    expect(screen.queryAllByTestId("statements-unrecognised-row")).toHaveLength(
      0,
    );
    expect(screen.queryAllByTestId("statements-out-of-scope-row")).toHaveLength(
      0,
    );

    expandSummary("statements-unrecognised");
    expandSummary("statements-out-of-scope");

    expect(screen.getAllByTestId("statements-unrecognised-row")).toHaveLength(
      1,
    );
    expect(screen.getByTestId("statements-unrecognised-row")).toHaveTextContent(
      "Line 9",
    );
    expect(screen.getAllByTestId("statements-out-of-scope-row")).toHaveLength(
      1,
    );
    expect(screen.getByTestId("statements-out-of-scope-row")).toHaveTextContent(
      "Line 12",
    );
  });

  it("renders the no-period copy exactly when a record's period is null", async () => {
    await saveStatements([makeStatementRecord({ period: null })]);

    renderDrawer();

    await waitFor(() => {
      expect(screen.getByTestId("statements-record-period")).toHaveTextContent(
        "No row in this file carried a date",
      );
    });
    expect(
      screen.getByTestId("statements-record-period"),
    ).not.toHaveTextContent("Rows from");
  });

  it("record cards and the entries count sit inside the drawer body", async () => {
    await saveStatements([
      makeStatementRecord({
        unrecognisedRows: [
          { line: 9, raw: "transfer,row", reason: "unrecognisedType" },
        ],
      }),
    ]);

    renderDrawer();

    await waitFor(() => {
      expect(screen.getByTestId("statements-record")).toBeInTheDocument();
    });

    expect(
      screen
        .getByTestId("statements-record")
        .closest('[data-testid="source-details-drawer-body"]'),
    ).not.toBeNull();
    expandSummary("statements-unrecognised");
    expect(
      screen
        .getByTestId("statements-unrecognised-row")
        .closest('[data-testid="source-details-drawer-body"]'),
    ).not.toBeNull();
    expect(
      screen
        .getByTestId("statements-entries")
        .closest('[data-testid="source-details-drawer-body"]'),
    ).not.toBeNull();
  });

  it("separates the panel blocks with a consistent vertical gap", async () => {
    renderDrawer();

    await waitFor(() => {
      expect(screen.getByTestId("statements-entries")).toBeInTheDocument();
    });

    const panel = screen.getByTestId("source-details-drawer-body");
    expect(panel.className).toContain("gap-4");
    expect(panel.className).toContain("overflow-y-auto");
    expect(panel.className).toContain("min-h-0");
    expect(panel.className).toContain("flex-1");
    expect(
      screen.getByTestId("statements-entries").parentElement?.className,
    ).toContain("pb-2");
  });

  it("C14 — names an account that holds entries and no record apart from one that received nothing", async () => {
    await ledgerRepository.upsertEvents([
      makeAcquisitionEvent({ id: "evt_a", sourceId: "src_strike" }),
    ]);

    const { unmount } = renderDrawer();

    await waitFor(() => {
      expect(screen.getByTestId("statements-without-record")).toHaveTextContent(
        "This account holds 1 entry but no statement record on this device",
      );
      expect(
        screen
          .getByTestId("statements-without-record")
          .closest('[data-testid="source-details-drawer-body"]'),
      ).not.toBeNull();
    });

    unmount();
    await ledgerRepository.clear();
    renderDrawer(makeStrikeSource({ id: "src_empty", label: "Empty" }));

    await waitFor(() => {
      expect(screen.getByTestId("statements-empty")).toHaveTextContent(
        "No statement has landed in this account.",
      );
      expect(
        screen
          .getByTestId("statements-empty")
          .closest('[data-testid="source-details-drawer-body"]'),
      ).not.toBeNull();
    });
  });

  it("C14 — names a wallet's no-record state by its scan", async () => {
    await upsertSources([
      makeStrikeSource({ id: "src_cold", kind: "wallet", label: "Cold" }),
    ]);
    await ledgerRepository.upsertEvents([
      makeAcquisitionEvent({ id: "evt_a", sourceId: "src_cold" }),
    ]);

    renderDrawer(
      makeStrikeSource({ id: "src_cold", kind: "wallet", label: "Cold" }),
    );

    await waitFor(() => {
      expect(screen.getByTestId("statements-wallet")).toHaveTextContent(
        "A wallet's entries come from its scanned addresses",
      );
      expect(
        screen
          .getByTestId("statements-wallet")
          .closest('[data-testid="source-details-drawer-body"]'),
      ).not.toBeNull();
    });
  });

  it("renders a statements read that has not settled, and one that failed, as their own states", async () => {
    vi.spyOn(statementRepository, "listStatementsForSource").mockImplementation(
      () => new Promise<readonly StatementRecord[]>(() => {}),
    );

    const { unmount } = renderDrawer();

    await waitFor(() => {
      expect(screen.getByTestId("statements-checking")).toBeInTheDocument();
      expect(
        screen
          .getByTestId("statements-checking")
          .closest('[data-testid="source-details-drawer-body"]'),
      ).not.toBeNull();
    });

    unmount();
    vi.spyOn(statementRepository, "listStatementsForSource").mockRejectedValue(
      new Error("the store is unavailable"),
    );
    renderDrawer();

    await waitFor(() => {
      expect(screen.getByTestId("statements-failed")).toBeInTheDocument();
    });
    expect(screen.getByTestId("statements-retry")).toBeInTheDocument();
    expect(
      screen
        .getByTestId("statements-retry")
        .closest('[data-testid="source-details-drawer-body"]'),
    ).not.toBeNull();
    expect(screen.queryByTestId("statements-empty")).toBeNull();
  });

  it("retries a failed read without reloading the drawer", async () => {
    vi.spyOn(statementRepository, "listStatementsForSource")
      .mockRejectedValueOnce(new Error("the store is unavailable"))
      .mockResolvedValue([
        makeStatementRecord({
          importedAt: Date.UTC(2026, 8, 30, 12),
          period: {
            from: Date.UTC(2026, 8, 1, 9, 15, 20),
            to: Date.UTC(2026, 8, 14, 15, 14, 35),
          },
        }),
      ]);

    renderDrawer();

    await waitFor(() => {
      expect(screen.getByTestId("statements-failed")).toBeInTheDocument();
    });

    fireEvent.click(screen.getByTestId("statements-retry"));

    await waitFor(() => {
      expect(screen.getByTestId("statements-record")).toBeInTheDocument();
    });
  });
  it("orders records most-recently-landed first regardless of file name", async () => {
    await saveStatements([
      makeStatementRecord({
        fileName: "a-earlier.csv",
        importedAt: Date.UTC(2026, 0, 10, 12),
      }),
      makeStatementRecord({
        fileName: "z-later.csv",
        importedAt: Date.UTC(2026, 8, 30, 12),
      }),
    ]);

    renderDrawer();

    await waitFor(() => {
      expect(screen.getAllByTestId("statements-record")).toHaveLength(2);
    });

    expect(
      screen
        .getAllByTestId("statements-record-file")
        .map((element) => element.textContent),
    ).toEqual(["z-later.csv", "a-earlier.csv"]);
  });

  it("never shows a manual source the wallet copy", async () => {
    await upsertSources([
      makeStrikeSource({ id: "src_manual", kind: "manual", label: "Manual" }),
    ]);
    await ledgerRepository.upsertEvents([
      makeAcquisitionEvent({ id: "evt_a", sourceId: "src_manual" }),
    ]);

    const { unmount } = renderDrawer(
      makeStrikeSource({ id: "src_manual", kind: "manual", label: "Manual" }),
    );

    await waitFor(() => {
      expect(screen.getByTestId("statements-without-record")).toHaveTextContent(
        "This account holds 1 entry but no statement record on this device",
      );
    });
    expect(screen.queryByTestId("statements-wallet")).toBeNull();
    expect(screen.getByTestId("source-details-statements")).toBeInTheDocument();

    unmount();
    await ledgerRepository.clear();
    renderDrawer(
      makeStrikeSource({ id: "src_manual", kind: "manual", label: "Manual" }),
    );

    await waitFor(() => {
      expect(screen.getByTestId("statements-empty")).toHaveTextContent(
        "No statement has landed in this account.",
      );
    });
    expect(screen.queryByTestId("statements-wallet")).toBeNull();
  });

  it("clicking a source label opens the drawer on the Statements tab", async () => {
    await clearSources();
    await upsertSources([
      makeStrikeSource({ id: "src_strike", kind: "strike", label: "Strike" }),
      makeStrikeSource({
        id: "src_coinbase",
        kind: "coinbase",
        label: "Coinbase",
      }),
      makeStrikeSource({ id: "src_cold", kind: "wallet", label: "Cold" }),
    ]);

    renderScreen();

    await waitFor(() => {
      expect(screen.getAllByTestId("source-row")).toHaveLength(3);
    });

    for (const label of ["Strike", "Coinbase", "Cold"]) {
      fireEvent.click(
        screen.getByRole("button", { name: `Open details for ${label}` }),
      );

      expect(
        await screen.findByTestId("source-details-drawer"),
      ).toBeInTheDocument();
      expect(
        screen.getByTestId("source-details-statements"),
      ).toBeInTheDocument();
      expect(screen.getByRole("heading", { name: label })).toBeInTheDocument();
      expect(screen.getByTestId("source-details-drawer")).not.toHaveTextContent(
        `${label}'s statements`,
      );

      fireEvent.click(screen.getByRole("button", { name: "Close" }));

      await waitFor(() => {
        expect(screen.queryByTestId("source-details-drawer")).toBeNull();
      });
    }
  });

  it("titles the drawer with the source label on every tab", async () => {
    const { unmount } = renderDrawer();

    expect(screen.getByRole("heading", { name: "Strike" })).toBeInTheDocument();
    fireEvent.click(screen.getByTestId("source-details-tab-api-key"));
    expect(screen.getByRole("heading", { name: "Strike" })).toBeInTheDocument();
    unmount();

    const walletDrawer = await renderWalletDrawer();

    expect(screen.getByRole("heading", { name: "Cold" })).toBeInTheDocument();
    expect(
      screen.queryByTestId("source-details-tab-api-key"),
    ).not.toBeInTheDocument();
    walletDrawer.unmount();

    const manual = makeSource({
      id: "src_manual",
      kind: "manual",
      label: "Manual",
    });
    await upsertSources([manual]);
    renderDrawer(manual);

    expect(screen.getByRole("heading", { name: "Manual" })).toBeInTheDocument();
  });

  it("shows the statements description only inside the Statements tab", async () => {
    const description =
      "Each file that landed on this device, and the entries the account holds today.";
    const { unmount } = renderDrawer();

    expect(screen.getByText(description)).toBeInTheDocument();
    fireEvent.click(screen.getByTestId("source-details-tab-api-key"));
    expect(screen.queryByText(description)).not.toBeInTheDocument();
    expect(screen.getByTestId("source-details-drawer")).not.toHaveTextContent(
      description,
    );
    unmount();

    const coinbase = makeSource({
      id: "src_coinbase",
      kind: "coinbase",
      label: "Coinbase",
    });
    await upsertSources([coinbase]);
    const coinbaseDrawer = renderDrawer(coinbase);

    expect(screen.getByText(description)).toBeInTheDocument();
    fireEvent.click(screen.getByTestId("source-details-tab-api-key"));
    expect(screen.queryByText(description)).not.toBeInTheDocument();
    expect(
      await screen.findByText(
        "The Coinbase API key feed is not available yet.",
      ),
    ).toBeInTheDocument();
    coinbaseDrawer.unmount();

    await renderWalletDrawer();

    expect(screen.getByText(description)).toBeInTheDocument();
  });

  it("adds a statement to the open source without an account picker or label field", async () => {
    const coinbase = makeSource({
      id: "src_coinbase",
      kind: "coinbase",
      label: "Coinbase main",
    });
    await upsertSources([coinbase]);
    const sourcesBefore = await listSources();

    renderDrawer(coinbase);

    expect(screen.getByText("Add a statement")).toBeInTheDocument();
    expect(
      screen.queryByTestId("coinbase-account-select"),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByTestId("strike-account-select"),
    ).not.toBeInTheDocument();
    expect(screen.queryByTestId("source-label-input")).not.toBeInTheDocument();

    chooseFile(coinbaseFile());
    submitBoundForm("coinbase-csv-submit");

    expect(await screen.findByTestId("sources-import-report")).toBeVisible();
    await waitFor(() => {
      expect(screen.getByTestId("statements-record-file")).toHaveTextContent(
        "coinbase-transactions.csv",
      );
    });
    expect(await listSources()).toHaveLength(sourcesBefore.length);
    expect(
      (await listSources()).find((source) => source.id === coinbase.id)
        ?.lastSyncedAt,
    ).not.toBeNull();
    expect(
      (await ledgerRepository.listEvents()).filter(
        (event) => event.sourceId === coinbase.id,
      ),
    ).toHaveLength(5);
  });

  it("shows the import report in the tab and the new record first in history after importing", async () => {
    await saveStatements([
      makeStatementRecord({
        fileName: "older.csv",
        importedAt: Date.UTC(2026, 0, 10, 12),
      }),
    ]);

    renderDrawer();
    chooseFile(strikeFile("new-statement.csv"));
    submitBoundForm("strike-csv-submit");

    expect(await screen.findByTestId("sources-import-report")).toBeVisible();
    await waitFor(() => {
      expect(screen.getAllByTestId("statements-record")).toHaveLength(2);
    });
    expect(
      screen
        .getAllByTestId("statements-record-file")
        .map((element) => element.textContent),
    ).toEqual(["new-statement.csv", "older.csv"]);

    const firstRecord = screen.getAllByTestId("statements-record")[0];

    expect(firstRecord).toBeDefined();
    if (firstRecord === undefined) {
      throw new Error("the new record is missing");
    }
    expect(
      within(firstRecord).queryAllByTestId("statements-unrecognised-row"),
    ).toHaveLength(0);
    fireEvent.click(within(firstRecord).getByTestId("statements-unrecognised"));
    expect(
      within(firstRecord).getAllByTestId("statements-unrecognised-row"),
    ).toHaveLength(5);
  });

  it("a wallet source drawer renders no add form", async () => {
    await renderWalletDrawer();

    await waitFor(() => {
      expect(screen.getByTestId("statements-wallet")).toBeInTheDocument();
    });
    expect(screen.queryByTestId("sources-csv-input")).not.toBeInTheDocument();
    expect(screen.queryByTestId("strike-csv-submit")).not.toBeInTheDocument();
    expect(screen.queryByTestId("coinbase-csv-submit")).not.toBeInTheDocument();
    expect(screen.queryByText("Add a statement")).not.toBeInTheDocument();
  });

  it("a manual source drawer renders no add form", async () => {
    const manual = makeSource({
      id: "src_manual",
      kind: "manual",
      label: "Manual",
    });
    await upsertSources([manual]);

    renderDrawer(manual);

    await waitFor(() => {
      expect(screen.getByTestId("statements-empty")).toBeInTheDocument();
    });
    expect(screen.queryByTestId("sources-csv-input")).not.toBeInTheDocument();
    expect(screen.queryByTestId("strike-csv-submit")).not.toBeInTheDocument();
    expect(screen.queryByTestId("coinbase-csv-submit")).not.toBeInTheDocument();
    expect(screen.queryByText("Add a statement")).not.toBeInTheDocument();
  });

  it("re-importing the same file into the bound source updates its one record in place", async () => {
    renderDrawer();

    chooseFile(strikeFile());
    submitBoundForm("strike-csv-submit");
    await screen.findByTestId("sources-import-report");
    await waitFor(() => {
      expect(screen.getAllByTestId("statements-record")).toHaveLength(1);
    });

    fireEvent.click(screen.getByTestId("strike-csv-done"));
    chooseFile(strikeFile());
    submitBoundForm("strike-csv-submit");
    await screen.findByTestId("sources-import-report");

    await waitFor(() => {
      expect(screen.getAllByTestId("statements-record")).toHaveLength(1);
    });
    expect(screen.getByTestId("statements-record-file")).toHaveTextContent(
      "statement.csv",
    );
    expect(
      await statementRepository.listStatementsForSource("src_strike"),
    ).toHaveLength(1);
  });

  it("opens an exchange drawer on Statements with an Api Key tab after it", async () => {
    renderDrawer();

    const statementsTab = screen.getByTestId("source-details-tab-statements");
    const apiKeyTab = screen.getByTestId("source-details-tab-api-key");
    expect(statementsTab).toHaveAttribute("aria-selected", "true");
    expect(apiKeyTab).toHaveAttribute("aria-selected", "false");
    expect(screen.getByTestId("source-details-statements")).toBeInTheDocument();

    fireEvent.click(apiKeyTab);

    expect(apiKeyTab).toHaveAttribute("aria-selected", "true");
    expect(screen.getByTestId("source-api-key-tab")).toBeInTheDocument();
    expect(
      screen.queryByTestId("source-details-statements"),
    ).not.toBeInTheDocument();
    expect(
      await screen.findByText("No key is kept for this account."),
    ).toBeInTheDocument();
  });

  it("renders no Api Key tab in a wallet or manual drawer", async () => {
    const wallet = makeSource({
      id: "src_wallet",
      kind: "wallet",
      label: "Wallet",
    });
    const { unmount } = renderDrawer(wallet);

    expect(
      screen.queryByTestId("source-details-tab-api-key"),
    ).not.toBeInTheDocument();
    expect(await screen.findByTestId("statements-wallet")).toBeInTheDocument();
    unmount();

    const manual = makeSource({
      id: "src_manual",
      kind: "manual",
      label: "Manual",
    });
    renderDrawer(manual);

    expect(
      await screen.findByTestId("source-details-statements"),
    ).toBeInTheDocument();
    expect(
      screen.queryByTestId("source-details-tab-api-key"),
    ).not.toBeInTheDocument();
  });

  it("shows a bound partial refusal in the tab beside the landed file's record", async () => {
    failSecondFile();

    renderDrawer();
    chooseFile(strikeFile("a.csv"));
    chooseFile(strikeFile("b.csv"));
    submitBoundForm("strike-csv-submit");

    const refusal = await screen.findByTestId("strike-csv-partial-error");

    expect(refusal).toHaveTextContent("Strike");
    expect(refusal).toHaveTextContent("1 file was not imported: b.csv");
    expect(screen.getByTestId("sources-import-report")).toBeVisible();
    await waitFor(() => {
      expect(screen.getByTestId("statements-record-file")).toHaveTextContent(
        "a.csv",
      );
    });
  });
});
