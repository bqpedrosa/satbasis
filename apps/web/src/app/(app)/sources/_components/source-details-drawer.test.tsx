import {
  type LedgerEvent,
  makeCoverageId,
  type Source,
  type StatementRecord,
} from "@satbasis/core";
import {
  COINBASE_CSV_EXPORT,
  STRIKE_CSV_STATEMENT,
} from "@satbasis/core/fixtures";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { WalletSummary } from "@/lib";
import {
  clearChainState,
  clearSources,
  clearStatements,
  ledgerRepository,
  listSources,
  recordAddresses,
  recordCoverage,
  recordUtxos,
  saveStatements,
  saveWalletSource,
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
import { makeAddress, makeUtxo } from "../../../../test/wallet-fixtures";
import { SourceDetailsDrawer } from "./source-details-drawer";
import { SourcesScreen } from "./sources-screen";

type SummariesRead = (
  ids: readonly string[],
) => Promise<Record<string, WalletSummary>>;

const summariesGate = vi.hoisted(() => ({
  impl: null as SummariesRead | null,
}));

vi.mock("@/lib/wallet-summary-store", async (importOriginal) => {
  const actual =
    await importOriginal<typeof import("@/lib/wallet-summary-store")>();

  return {
    ...actual,
    readWalletSummaries: (ids: readonly string[]) =>
      summariesGate.impl === null
        ? actual.readWalletSummaries(ids)
        : summariesGate.impl(ids),
  };
});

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

const seedAddressRange = async (
  walletId: string,
  chain: 0 | 1,
  count: number,
  usedIndexes: readonly number[] = [],
): Promise<void> => {
  await recordAddresses(
    Array.from({ length: count }, (_unused, index) =>
      makeAddress(walletId, {
        chain,
        index,
        used: usedIndexes.includes(index),
        address: `bc1q${walletId}-${chain}-${index}`,
        derivationPath: `m/84'/0'/0'/${chain}/${index}`,
      }),
    ),
  );
};

const seedWalletHoldings = async (walletId = "src_cold"): Promise<void> => {
  await seedAddressRange(walletId, 0, 21, [0]);
  await seedAddressRange(walletId, 1, 5, [0]);
  await recordUtxos([
    makeUtxo(walletId, "tx_ext_a", 0, {
      valueSats: 100_000,
      linkedEventId: "evt_a",
    }),
    makeUtxo(walletId, "tx_ext_b", 0, {
      valueSats: 50_000,
      blockHeight: null,
      blockTime: null,
      linkedEventId: "evt_deleted_receipt",
    }),
    makeUtxo(walletId, "tx_ext_spent", 0, {
      valueSats: 70_000,
      spentByTxid: "tx_spend_confirmed",
      spentBlockHeight: 800_000,
      spentBlockTime: 1_700_000_000_000,
    }),
    makeUtxo(walletId, "tx_ext_mempool", 0, {
      valueSats: 30_000,
      spentByTxid: "tx_spend_mempool",
    }),
    makeUtxo(walletId, "tx_int_a", 0, {
      valueSats: 25_000,
      addressId: makeAddress(walletId, { chain: 1, index: 0 }).id,
      linkedEventId: "evt_a",
    }),
  ]);
  await recordCoverage([
    {
      id: makeCoverageId({ walletId, chain: 0 }),
      walletId,
      chain: 0,
      coveredAt: Date.now() - 3 * 60_000,
    },
  ]);
};

const walletUtxoTxids = (): (string | null)[] =>
  screen
    .getAllByTestId("wallet-utxo-row")
    .map((row) => within(row).getByTestId("wallet-utxo-txid").textContent);

const walletUtxoRowFor = (txidVout: string): HTMLElement => {
  const row = screen
    .getAllByTestId("wallet-utxo-row")
    .find((candidate) => candidate.textContent?.includes(txidVout));

  if (row === undefined) {
    throw new Error(`no UTXO row for ${txidVout}`);
  }

  return row;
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
  summariesGate.impl = null;
  await clearStatements();
  await clearChainState();
  await ledgerRepository.clear();
  await upsertSources([makeStrikeSource()]);
});

afterEach(async () => {
  vi.restoreAllMocks();
  summariesGate.impl = null;
  await clearStatements();
  await clearChainState();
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

  it("renders both tabs as pointer targets with a hover background", async () => {
    renderDrawer();

    const statementsTab = screen.getByTestId("source-details-tab-statements");
    const apiKeyTab = screen.getByRole("tab", { name: "API Key" });
    for (const tab of [statementsTab, apiKeyTab]) {
      expect(tab.className).toContain("cursor-pointer");
      expect(tab.className).toContain("hover:bg-muted");
      expect(tab.className).toContain("border-b-2");
      expect(tab.className).toContain("px-2");
      expect(tab.className).toContain("py-1");
      expect(tab.className).toContain("text-sm");
    }
    expect(statementsTab.className).toContain("border-foreground");
    expect(statementsTab.className).toContain("font-medium");
    expect(apiKeyTab.className).toContain("border-transparent");
    expect(apiKeyTab.className).toContain("text-muted-foreground");

    fireEvent.click(apiKeyTab);

    for (const tab of [statementsTab, apiKeyTab]) {
      expect(tab.className).toContain("cursor-pointer");
      expect(tab.className).toContain("hover:bg-muted");
    }
    expect(apiKeyTab.className).toContain("border-foreground");
    expect(apiKeyTab.className).toContain("font-medium");
    expect(statementsTab.className).toContain("border-transparent");
    expect(statementsTab.className).toContain("text-muted-foreground");
  });

  it("separates the entries block from the add form above it with top padding", async () => {
    renderDrawer();

    await waitFor(() => {
      expect(screen.getByTestId("statements-entries")).toBeInTheDocument();
    });

    const entriesBlock = screen.getByTestId("statements-entries").parentElement;
    expect(entriesBlock?.className).toContain("pt-4");
    expect(entriesBlock?.className).toContain("pb-2");
    expect(
      screen.getByTestId("source-details-drawer-body").className,
    ).toContain("gap-4");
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

  it("shows a wallet's scan state where its no-record line was", async () => {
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
      expect(screen.getByTestId("wallet-panel-not-scanned")).toHaveTextContent(
        "This wallet has not been scanned yet",
      );
      expect(screen.getByTestId("statements-entries")).toHaveTextContent("1");
      expect(
        screen
          .getByTestId("wallet-panel-not-scanned")
          .closest('[data-testid="source-details-drawer-body"]'),
      ).not.toBeNull();
    });
    expect(screen.queryByTestId("statements-wallet")).toBeNull();
    expect(screen.queryByTestId("source-details-statements")).toBeNull();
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
    expect(screen.queryByTestId("source-wallet-panel")).toBeNull();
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
    expect(screen.queryByTestId("source-wallet-panel")).toBeNull();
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
      if (label === "Cold") {
        expect(screen.getByTestId("source-wallet-panel")).toBeInTheDocument();
        expect(screen.queryByTestId("source-details-statements")).toBeNull();
      } else {
        expect(
          screen.getByTestId("source-details-statements"),
        ).toBeInTheDocument();
      }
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
    expect(
      screen.queryByTestId("source-details-tab-api-key"),
    ).not.toBeInTheDocument();
    coinbaseDrawer.unmount();

    await renderWalletDrawer();

    expect(screen.queryByText(description)).not.toBeInTheDocument();
    expect(screen.getByTestId("source-wallet-panel")).toBeInTheDocument();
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
      expect(screen.getByTestId("source-wallet-panel")).toBeInTheDocument();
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

  it("opens a Strike drawer on Statements with an API Key tab after it", async () => {
    renderDrawer();

    const statementsTab = screen.getByTestId("source-details-tab-statements");
    const apiKeyTab = screen.getByRole("tab", { name: "API Key" });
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

  it("shows Statements alone for a Coinbase source with no API-key tab or unavailable placeholder", async () => {
    const coinbase = makeSource({
      id: "src_coinbase",
      kind: "coinbase",
      label: "Coinbase",
    });
    await upsertSources([coinbase]);
    renderDrawer(coinbase);

    expect(
      await screen.findByTestId("source-details-statements"),
    ).toBeInTheDocument();
    expect(
      screen.queryByTestId("source-details-tab-api-key"),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByTestId("source-details-tab-statements"),
    ).not.toBeInTheDocument();
    expect(screen.queryByRole("tablist")).not.toBeInTheDocument();
    expect(
      screen.queryByTestId("source-api-key-coinbase"),
    ).not.toBeInTheDocument();
    expect(screen.getByTestId("source-details-drawer")).not.toHaveTextContent(
      "The Coinbase API key feed is not available yet.",
    );
    expect(Object.keys(messages.Sources.apiKeyTab)).toEqual([
      "persisted",
      "sessionOnly",
      "none",
      "add",
      "delete",
      "addDisabled",
      "removeTitle",
      "removeDescription",
      "removeConfirm",
      "removeCancel",
      "removePending",
    ]);
  });

  it("renders no API Key tab in a wallet or manual drawer", async () => {
    const wallet = makeSource({
      id: "src_wallet",
      kind: "wallet",
      label: "Wallet",
    });
    const { unmount } = renderDrawer(wallet);

    expect(
      screen.queryByTestId("source-details-tab-api-key"),
    ).not.toBeInTheDocument();
    expect(
      await screen.findByTestId("source-wallet-panel"),
    ).toBeInTheDocument();
    expect(screen.queryByTestId("source-details-statements")).toBeNull();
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

  it("shows per-chain outputs, sats, walked depth and boundary for a wallet", async () => {
    await ledgerRepository.upsertEvents([
      makeAcquisitionEvent({ id: "evt_a", sourceId: "src_cold" }),
    ]);
    await seedWalletHoldings();
    await renderWalletDrawer();

    await waitFor(() => {
      expect(
        screen.getByTestId("wallet-chain-external-found"),
      ).toHaveTextContent("21 addresses · 2 outputs · 150,000 sats");
    });
    expect(screen.getByTestId("wallet-chain-internal-found")).toHaveTextContent(
      "5 addresses · 1 output · 25,000 sats",
    );
    expect(
      screen.getByTestId("wallet-chain-external-coverage"),
    ).toHaveTextContent(
      "External chain: 21 addresses walked · the 20-address gap is proven · range covered 3 minutes ago",
    );
    const internalCoverage = screen.getByTestId(
      "wallet-chain-internal-coverage",
    );
    expect(internalCoverage).toHaveTextContent(
      "Change chain: 5 addresses walked · the 20-address gap was not proven, so funds may still sit beyond it",
    );
    expect(internalCoverage).not.toHaveTextContent("range covered");
  });

  it("lists only unspent UTXOs and they sum to the panel total", async () => {
    await seedWalletHoldings();
    await recordAddresses([makeAddress("src_other")]);
    await recordUtxos([
      makeUtxo("src_other", "tx_other_wallet", 0, {
        valueSats: 999_000,
        addressId: makeAddress("src_other").id,
      }),
    ]);
    const wallet = makeSource({
      id: "src_cold",
      kind: "wallet",
      label: "Cold",
    });
    await saveWalletSource({
      source: wallet,
      descriptor: "descriptor-never-rendered-for-tests",
    });
    await renderDrawer(wallet);

    await waitFor(() => {
      expect(walletUtxoTxids()).toEqual([
        "tx_ext_b:0",
        "tx_ext_a:0",
        "tx_int_a:0",
      ]);
    });
    const panel = screen.getByTestId("source-wallet-panel");
    expect(panel).not.toHaveTextContent("tx_ext_spent");
    expect(panel).not.toHaveTextContent("tx_ext_mempool");
    expect(panel).not.toHaveTextContent("tx_other_wallet");
    expect(panel).not.toHaveTextContent("bc1q");
    expect(panel).not.toHaveTextContent("m/84'");
    expect(panel).not.toHaveTextContent("descriptor-never-rendered-for-tests");
    expect(panel).not.toHaveTextContent("bc1qsrc_cold-1-0");
    expect(panel).not.toHaveTextContent("m/84'/0'/0'/1/0");
    const listedSats = screen
      .getAllByTestId("wallet-utxo-sats")
      .reduce(
        (total, node) =>
          total + Number((node.textContent ?? "").replace(/[^0-9]/g, "")),
        0,
      );
    const headerSats = [
      screen.getByTestId("wallet-chain-external-found").textContent,
      screen.getByTestId("wallet-chain-internal-found").textContent,
    ].reduce((total, line) => {
      const match = /([0-9,]+) sats/.exec(line ?? "");
      return total + Number((match?.[1] ?? "0").replace(/,/g, ""));
    }, 0);
    expect(listedSats).toBe(175_000);
    expect(listedSats).toBe(headerSats);
    const internal = walletUtxoRowFor("tx_int_a:0");
    const txid = within(internal).getByTestId("wallet-utxo-txid");
    expect(txid.textContent).toBe("tx_int_a:0");
    expect(txid).toHaveClass("select-text");
    expect(txid).toHaveClass("wrap-anywhere");
    expect(internal.firstElementChild).toBe(txid);
    expect(txid.parentElement).toBe(internal);
    for (const [testId, label, value] of [
      ["wallet-utxo-sats", "Amount", "25,000 sats"],
      ["wallet-utxo-chain", "Address", "Change chain #0"],
      ["wallet-utxo-block-time", "Block time", "Nov 14, 2023"],
    ] as const) {
      const valueNode = within(internal).getByTestId(testId);
      const group = valueNode.parentElement;
      expect(valueNode.textContent).toBe(value);
      expect(group?.children).toHaveLength(2);
      expect(group?.children[0]?.textContent).toBe(label);
      expect(group?.children[0]).toHaveClass("text-xs");
      expect(group?.children[0]).toHaveClass("text-muted-foreground");
      expect(group?.children[1]).toBe(valueNode);
    }
    expect(within(internal).queryByTestId("wallet-utxo-index")).toBeNull();
  });

  it("orders unconfirmed first, then newest, then txid and vout", async () => {
    await seedWalletHoldings();
    await recordUtxos([
      makeUtxo("src_cold", "tx_aaa", 1, { valueSats: 1_000 }),
      makeUtxo("src_cold", "tx_aaa", 0, { valueSats: 2_000 }),
    ]);
    const drawer = await renderWalletDrawer();
    const expected = [
      "tx_ext_b:0",
      "tx_aaa:0",
      "tx_aaa:1",
      "tx_ext_a:0",
      "tx_int_a:0",
    ];

    await waitFor(() => {
      expect(walletUtxoTxids()).toEqual(expected);
    });
    const unconfirmedRow = walletUtxoRowFor("tx_ext_b:0");
    const unconfirmedBlockTime = within(unconfirmedRow).getByTestId(
      "wallet-utxo-block-time",
    );
    expect(unconfirmedBlockTime.textContent).toBe("Unconfirmed");
    expect(unconfirmedBlockTime.parentElement?.children[0]?.textContent).toBe(
      "Block time",
    );
    expect(unconfirmedBlockTime.parentElement?.children[1]).toBe(
      unconfirmedBlockTime,
    );
    drawer.unmount();
    await renderWalletDrawer();

    await waitFor(() => {
      expect(walletUtxoTxids()).toEqual(expected);
    });
  });

  it("keeps aggregates outside the scrolling list", async () => {
    await seedWalletHoldings();
    await renderWalletDrawer();

    await waitFor(() => {
      expect(screen.getByTestId("wallet-utxo-list")).toBeInTheDocument();
      expect(walletUtxoTxids()).toHaveLength(3);
    });
    const list = screen.getByTestId("wallet-utxo-list");
    for (const testId of [
      "wallet-chain-external",
      "wallet-chain-internal",
      "wallet-chain-external-found",
      "wallet-chain-internal-found",
    ]) {
      expect(list).not.toContainElement(screen.getByTestId(testId));
      expect(within(list).queryByTestId(testId)).toBeNull();
    }
    expect(list.className).toContain("overflow-y-auto");
  });

  it("never-scanned wallet shows not-scanned and no zero figures", async () => {
    await ledgerRepository.upsertEvents([
      makeAcquisitionEvent({ id: "evt_a", sourceId: "src_cold" }),
    ]);
    await renderWalletDrawer();

    await waitFor(() => {
      expect(
        screen.getByTestId("wallet-panel-not-scanned"),
      ).toBeInTheDocument();
    });
    expect(screen.getByTestId("statements-entries")).toHaveTextContent("1");
    expect(screen.queryByTestId("wallet-chain-external")).toBeNull();
    expect(screen.queryByTestId("wallet-chain-internal")).toBeNull();
    expect(screen.queryAllByTestId("wallet-utxo-row")).toHaveLength(0);
    expect(screen.queryByTestId("wallet-utxo-list")).toBeNull();
    expect(screen.getByTestId("source-wallet-panel")).not.toHaveTextContent(
      "0 outputs",
    );
    expect(screen.getByTestId("source-wallet-panel")).not.toHaveTextContent(
      "0 sats",
    );
  });

  it("scanned-empty wallet shows coverage and no outputs found", async () => {
    await seedAddressRange("src_cold", 0, 20);
    await seedAddressRange("src_cold", 1, 20);
    await renderWalletDrawer();

    await waitFor(() => {
      expect(screen.getByTestId("wallet-panel-no-outputs")).toHaveTextContent(
        "No outputs found at the walked addresses.",
      );
    });
    expect(screen.queryByTestId("wallet-panel-not-scanned")).toBeNull();
    expect(
      screen.getByTestId("wallet-chain-external-coverage"),
    ).toHaveTextContent(
      "External chain: 20 addresses walked · the 20-address gap is proven",
    );
    expect(
      screen.getByTestId("wallet-chain-internal-coverage"),
    ).toHaveTextContent(
      "Change chain: 20 addresses walked · the 20-address gap is proven",
    );
    expect(screen.getByTestId("wallet-chain-external-found")).toHaveTextContent(
      "20 addresses · 0 outputs · 0 sats",
    );
    expect(screen.getByTestId("wallet-utxo-list")).toBeInTheDocument();
    expect(screen.queryAllByTestId("wallet-utxo-row")).toHaveLength(0);
  });

  it("failed or inconclusive walk marks figures a lower bound", async () => {
    const wallet = makeSource({
      id: "src_cold",
      kind: "wallet",
      label: "Cold",
      lastError: "CHAIN_UPSTREAM_TIMEOUT",
    });
    await upsertSources([wallet]);
    await seedWalletHoldings();
    const failed = renderDrawer(wallet);

    await waitFor(() => {
      expect(screen.getByTestId("wallet-panel-lower-bound")).toHaveTextContent(
        "lower bound",
      );
    });
    expect(screen.getByTestId("wallet-chain-external-found")).toHaveTextContent(
      "2 outputs · 150,000 sats",
    );
    failed.unmount();

    summariesGate.impl = async () => ({
      src_cold: {
        addresses: 26,
        outputs: 3,
        sats: 175_000,
        offersExtension: true,
        chains: {
          external: {
            addresses: 21,
            outputs: 2,
            sats: 150_000,
            walkedTo: 20,
            boundaryState: "inconclusive",
            gapProven: false,
            coveredAt: null,
          },
          internal: {
            addresses: 5,
            outputs: 1,
            sats: 25_000,
            walkedTo: 4,
            boundaryState: "limitReachedBoundaryUnused",
            gapProven: false,
            coveredAt: null,
          },
        },
      },
    });
    const inconclusive = makeSource({
      id: "src_cold",
      kind: "wallet",
      label: "Cold",
    });
    await upsertSources([inconclusive]);
    renderDrawer(inconclusive);

    await waitFor(() => {
      expect(screen.getByTestId("wallet-panel-lower-bound")).toHaveTextContent(
        "lower bound",
      );
    });
    expect(screen.getByTestId("wallet-chain-external-found")).toHaveTextContent(
      "2 outputs · 150,000 sats",
    );
    expect(
      screen.getByTestId("wallet-chain-external-coverage"),
    ).toHaveTextContent("the walk stopped before it proved the gap");
  });

  it("undecided line renders only above zero", async () => {
    await ledgerRepository.upsertEvents([
      makeAcquisitionEvent({ id: "evt_a", sourceId: "src_cold" }),
    ]);
    await seedAddressRange("src_cold", 0, 1, [0]);
    await recordUtxos([
      makeUtxo("src_cold", "tx_decided", 0, {
        valueSats: 40_000,
        linkedEventId: "evt_a",
      }),
    ]);
    const settled = await renderWalletDrawer();

    await waitFor(() => {
      expect(
        screen.getByTestId("wallet-chain-external-found"),
      ).toHaveTextContent("1 output · 40,000 sats");
    });
    expect(screen.queryByTestId("wallet-panel-undecided")).toBeNull();
    settled.unmount();

    await clearChainState();
    await ledgerRepository.clear();
    await seedAddressRange("src_cold", 0, 1, [0]);
    await recordUtxos([
      makeUtxo("src_cold", "tx_undecided", 0, { valueSats: 40_000 }),
    ]);
    await renderWalletDrawer();

    expect(
      await screen.findByTestId("wallet-panel-undecided"),
    ).toHaveTextContent("1 undecided output · 40,000 sats");
  });

  it("wallet panel replaces the statements panel and keeps the entries count", async () => {
    await ledgerRepository.upsertEvents([
      makeAcquisitionEvent({ id: "evt_a", sourceId: "src_cold" }),
      makeAcquisitionEvent({ id: "evt_b", sourceId: "src_cold" }),
    ]);
    const walletDrawer = await renderWalletDrawer();

    await waitFor(() => {
      expect(screen.getByTestId("source-wallet-panel")).toBeInTheDocument();
      expect(screen.getByTestId("statements-entries")).toHaveTextContent("2");
    });
    expect(
      screen
        .getByTestId("statements-entries")
        .closest('[data-slot="sheet-header"]'),
    ).not.toBeNull();
    expect(
      screen.getByTestId("source-details-drawer-body"),
    ).not.toContainElement(screen.getByTestId("statements-entries"));
    expect(screen.queryByTestId("source-details-tab-statements")).toBeNull();
    expect(screen.queryByTestId("source-details-tab-api-key")).toBeNull();
    expect(screen.queryByTestId("source-details-statements")).toBeNull();
    expect(screen.getByTestId("source-details-drawer")).not.toHaveTextContent(
      "Each file that landed on this device",
    );
    walletDrawer.unmount();

    renderDrawer();

    expect(
      screen.getByTestId("source-details-tab-statements"),
    ).toBeInTheDocument();
    expect(
      screen.getByTestId("source-details-tab-api-key"),
    ).toBeInTheDocument();
    expect(screen.getByTestId("source-details-statements")).toBeInTheDocument();
  });

  it("unsettled summary shows no aggregates and no not-scanned reading", async () => {
    await ledgerRepository.upsertEvents([
      makeAcquisitionEvent({ id: "evt_a", sourceId: "src_cold" }),
    ]);
    await seedAddressRange("src_cold", 0, 1, [0]);
    await recordUtxos([
      makeUtxo("src_cold", "tx_unsettled_undecided", 0, {
        valueSats: 40_000,
      }),
    ]);
    const settled = await renderWalletDrawer();

    expect(
      await screen.findByTestId("wallet-panel-undecided"),
    ).toHaveTextContent("1 undecided output · 40,000 sats");
    settled.unmount();

    summariesGate.impl = () => new Promise(() => {});
    await renderWalletDrawer();

    await waitFor(() => {
      expect(screen.getByTestId("statements-entries")).toHaveTextContent("1");
    });
    expect(screen.queryByTestId("wallet-panel-undecided")).toBeNull();
    expect(screen.queryByTestId("wallet-panel-not-scanned")).toBeNull();
    expect(screen.queryByTestId("wallet-chain-external")).toBeNull();
    expect(screen.queryByTestId("wallet-panel-no-outputs")).toBeNull();
    expect(screen.queryAllByTestId("wallet-utxo-row")).toHaveLength(0);
    expect(screen.queryByTestId("wallet-utxo-list")).toBeNull();
    expect(screen.getByTestId("source-wallet-panel")).not.toHaveTextContent(
      "0 sats",
    );
  });

  it("wallet entries keep their checking and failed readings", async () => {
    vi.spyOn(ledgerRepository, "listEvents").mockImplementation(
      () => new Promise<LedgerEvent[]>(() => {}),
    );
    const checking = await renderWalletDrawer();

    await waitFor(() => {
      expect(
        screen.getByTestId("statements-entries-checking"),
      ).toBeInTheDocument();
    });
    checking.unmount();

    vi.spyOn(ledgerRepository, "listEvents").mockRejectedValue(
      new Error("the store is unavailable"),
    );
    await renderWalletDrawer();

    await waitFor(() => {
      expect(screen.getByTestId("statements-entries-failed")).toHaveTextContent(
        "Couldn't check the entries this account holds.",
      );
    });
    expect(screen.queryByTestId("statements-entries")).toBeNull();
  });
});
