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
import { SourceStatementsDialog } from "./source-statements-dialog";

const makeStrikeSource = (overrides: Partial<Source> = {}): Source =>
  makeSource({
    id: "src_strike",
    kind: "strike",
    label: "Strike",
    ...overrides,
  });

const renderDialog = (source: Source = makeStrikeSource()) =>
  render(
    <NextIntlClientProvider locale="en" messages={messages}>
      <QueryClientProvider
        client={
          new QueryClient({ defaultOptions: { queries: { retry: false } } })
        }
      >
        <SourceStatementsDialog source={source} onOpenChange={() => {}} />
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

describe("SourceStatementsDialog", () => {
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

    renderDialog();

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

  it("record cards sit inside dialog-body while the entries count stays outside it", async () => {
    await saveStatements([
      makeStatementRecord({
        unrecognisedRows: [
          { line: 9, raw: "transfer,row", reason: "unrecognisedType" },
        ],
      }),
    ]);

    renderDialog();

    await waitFor(() => {
      expect(screen.getByTestId("statements-record")).toBeInTheDocument();
    });

    expect(
      screen
        .getByTestId("statements-record")
        .closest('[data-slot="dialog-body"]'),
    ).not.toBeNull();
    expandSummary("statements-unrecognised");
    expect(
      screen
        .getByTestId("statements-unrecognised-row")
        .closest('[data-slot="dialog-body"]'),
    ).not.toBeNull();
    expect(
      screen
        .getByTestId("statements-entries")
        .closest('[data-slot="dialog-body"]'),
    ).toBeNull();
  });

  it("C14 — names an account that holds entries and no record apart from one that received nothing", async () => {
    await ledgerRepository.upsertEvents([
      makeAcquisitionEvent({ id: "evt_a", sourceId: "src_strike" }),
    ]);

    const { unmount } = renderDialog();

    await waitFor(() => {
      expect(screen.getByTestId("statements-without-record")).toHaveTextContent(
        "This account holds 1 entry but no statement record on this device",
      );
      expect(
        screen
          .getByTestId("statements-without-record")
          .closest('[data-slot="dialog-body"]'),
      ).not.toBeNull();
    });

    unmount();
    await ledgerRepository.clear();
    renderDialog(makeStrikeSource({ id: "src_empty", label: "Empty" }));

    await waitFor(() => {
      expect(screen.getByTestId("statements-empty")).toHaveTextContent(
        "No statement has landed in this account.",
      );
      expect(
        screen
          .getByTestId("statements-empty")
          .closest('[data-slot="dialog-body"]'),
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

    renderDialog(
      makeStrikeSource({ id: "src_cold", kind: "wallet", label: "Cold" }),
    );

    await waitFor(() => {
      expect(screen.getByTestId("statements-wallet")).toHaveTextContent(
        "A wallet's entries come from its scanned addresses",
      );
      expect(
        screen
          .getByTestId("statements-wallet")
          .closest('[data-slot="dialog-body"]'),
      ).not.toBeNull();
    });
  });

  it("renders a statements read that has not settled, and one that failed, as their own states", async () => {
    vi.spyOn(statementRepository, "listStatementsForSource").mockImplementation(
      () => new Promise<readonly StatementRecord[]>(() => {}),
    );

    const { unmount } = renderDialog();

    await waitFor(() => {
      expect(screen.getByTestId("statements-checking")).toBeInTheDocument();
      expect(
        screen
          .getByTestId("statements-checking")
          .closest('[data-slot="dialog-body"]'),
      ).not.toBeNull();
    });

    unmount();
    vi.spyOn(statementRepository, "listStatementsForSource").mockRejectedValue(
      new Error("the store is unavailable"),
    );
    renderDialog();

    await waitFor(() => {
      expect(screen.getByTestId("statements-failed")).toBeInTheDocument();
    });
    expect(screen.getByTestId("statements-retry")).toBeInTheDocument();
    expect(
      screen
        .getByTestId("statements-retry")
        .closest('[data-slot="dialog-body"]'),
    ).not.toBeNull();
    expect(screen.queryByTestId("statements-empty")).toBeNull();
  });

  it("retries a failed read without reloading the dialog", async () => {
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

    renderDialog();

    await waitFor(() => {
      expect(screen.getByTestId("statements-failed")).toBeInTheDocument();
    });

    fireEvent.click(screen.getByTestId("statements-retry"));

    await waitFor(() => {
      expect(screen.getByTestId("statements-record")).toBeInTheDocument();
    });
  });
});
