import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import type { Source, StatementRecord } from "@zk-sats/core";
import { NextIntlClientProvider } from "next-intl";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  clearSources,
  clearStatements,
  ledgerRepository,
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

  it("record cards sit inside the drawer body while the entries count stays outside it", async () => {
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
    ).toBeNull();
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
      expect(screen.getByTestId("source-details-drawer")).toHaveTextContent(
        `${label}'s statements`,
      );

      fireEvent.click(screen.getByRole("button", { name: "Close" }));

      await waitFor(() => {
        expect(screen.queryByTestId("source-details-drawer")).toBeNull();
      });
    }
  });
});
