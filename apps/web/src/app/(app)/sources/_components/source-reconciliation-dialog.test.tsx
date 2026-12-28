import type { ReconciliationRecord, Source } from "@satbasis/core";
import { fireEvent, render, screen, within } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ReconciliationRun } from "@/hooks/use-run-strike-reconciliation";
import messages from "../../../../../messages/en.json";
import { makeReconciliationRecord } from "../../../../test/reconciliation-fixtures";
import { SourceReconciliationDialog } from "./source-reconciliation-dialog";

const runState = {
  isPending: false,
  isError: false,
  data: undefined as ReconciliationRun | undefined,
  mutate: vi.fn(),
  reset: vi.fn(),
};

const reconciliationState: {
  status: "checking" | "failed" | "settled";
  record: ReconciliationRecord | null;
  deposits: readonly {
    transactionId: string;
    occurredAt: number;
    settlementCurrency: string;
    amountMinor: number;
  }[];
  retry?: () => void;
} = {
  status: "settled",
  record: null,
  deposits: [],
};

vi.mock("@/hooks", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/hooks")>();

  return {
    ...actual,
    useSourceReconciliation: () => reconciliationState,
    useRunStrikeReconciliation: () => runState,
  };
});

const SOURCE: Source = {
  id: "src_strike",
  kind: "strike",
  label: "Strike",
  status: "active",
  lastSyncedAt: null,
  lastError: null,
  createdAt: 1_700_000_000_000,
  updatedAt: 1_700_000_000_000,
};

const record = makeReconciliationRecord;

const copy = messages.Sources.reconcile;

const renderDialog = () =>
  render(
    <NextIntlClientProvider locale="en" messages={messages}>
      <SourceReconciliationDialog source={SOURCE} onOpenChange={vi.fn()} />
    </NextIntlClientProvider>,
  );

beforeEach(() => {
  runState.isPending = false;
  runState.isError = false;
  runState.data = undefined;
  runState.mutate.mockClear();
  reconciliationState.status = "settled";
  reconciliationState.record = null;
  reconciliationState.deposits = [];
});

describe("SourceReconciliationDialog", () => {
  it("renders the stored record and asks the host for nothing on open", () => {
    reconciliationState.record = record();

    renderDialog();

    expect(screen.getByTestId("reconcile-trading")).toHaveTextContent(
      "118,500 sats",
    );
    expect(screen.getByTestId("reconcile-stack-total")).toHaveTextContent(
      "0 sats",
    );
    expect(screen.getByTestId("reconcile-ledger")).toHaveTextContent(
      "118,500 sats",
    );
    expect(screen.getByTestId("reconcile-exchange")).toHaveTextContent(
      "118,500 sats",
    );
    expect(screen.getByTestId("reconcile-match")).toHaveTextContent(copy.match);
    expect(screen.getByTestId("reconcile-checked-at")).toHaveTextContent(
      "2025",
    );
    expect(runState.mutate).not.toHaveBeenCalled();
  });

  it("adds every open Stack and renders its name as user text", () => {
    reconciliationState.record = record({
      currentSats: 120_000,
      ledgerSats: 170_000,
      stacks: [
        { name: "<b>Vacation</b>", sats: 40_000 },
        { name: "Taxes", sats: 10_000 },
      ],
    });

    renderDialog();

    const stacks = screen.getAllByTestId("reconcile-stack");

    expect(stacks).toHaveLength(2);
    expect(stacks[0]).toHaveTextContent("<b>Vacation</b>: 40,000 sats");
    expect(within(stacks[0] as HTMLElement).queryByRole("bold")).toBeNull();
    expect(screen.getByTestId("reconcile-stack-total")).toHaveTextContent(
      "50,000 sats",
    );
    expect(screen.getByTestId("reconcile-exchange")).toHaveTextContent(
      "170,000 sats",
    );
    expect(screen.getByTestId("reconcile-match")).toBeInTheDocument();
  });

  it("shows the four explanatory figures only beside a difference", () => {
    reconciliationState.record = record({
      pendingSats: 10_000,
      reservedSats: 20_000,
      outgoingSats: 30_000,
      availableSats: 70_000,
    });

    const { unmount } = renderDialog();

    expect(screen.queryByTestId("reconcile-explain")).toBeNull();
    expect(screen.getByTestId("reconcile-match")).toBeInTheDocument();

    unmount();
    reconciliationState.record = record({
      ledgerSats: 118_500,
      currentSats: 120_000,
      pendingSats: 10_000,
      reservedSats: 20_000,
      outgoingSats: 30_000,
      availableSats: 70_000,
    });
    renderDialog();

    expect(screen.getByTestId("reconcile-explain-pending")).toHaveTextContent(
      "10,000 sats",
    );
    expect(screen.getByTestId("reconcile-explain-reserved")).toHaveTextContent(
      "20,000 sats",
    );
    expect(screen.getByTestId("reconcile-explain-outgoing")).toHaveTextContent(
      "30,000 sats",
    );
    expect(screen.getByTestId("reconcile-explain-available")).toHaveTextContent(
      "70,000 sats",
    );
    expect(screen.getByTestId("reconcile-difference")).toHaveTextContent(
      "1,500 sats",
    );
  });

  it("names which side holds more when the figures differ", () => {
    reconciliationState.record = record({
      ledgerSats: 120_000,
      currentSats: 118_500,
    });

    renderDialog();

    expect(screen.getByTestId("reconcile-difference")).toHaveTextContent(
      copy.difference.replace("{sats}", "1,500"),
    );
  });

  it("states a never-checked account and names no difference", () => {
    renderDialog();

    expect(screen.getByTestId("reconcile-never-checked")).toHaveTextContent(
      copy.neverChecked,
    );
    expect(screen.queryByTestId("reconcile-match")).toBeNull();
    expect(screen.queryByTestId("reconcile-difference")).toBeNull();
  });

  it("states each refusal with its own string", () => {
    const cases = [
      { reason: "noKey", testId: "reconcile-noKey" },
      { reason: "refused", testId: "reconcile-refused" },
      { reason: "rateLimited", testId: "reconcile-rateLimited" },
      { reason: "unreachable", testId: "reconcile-unreachable" },
      { reason: "unusable", testId: "reconcile-unusableAnswer" },
    ] as const;

    for (const { reason, testId } of cases) {
      runState.data = { ok: false, reason };
      const { unmount } = renderDialog();

      expect(screen.getByTestId(testId)).toHaveTextContent(
        copy[reason === "unusable" ? "unusableAnswer" : reason],
      );

      unmount();
    }
  });

  it("keeps the previous record rendering beside a refusal", () => {
    reconciliationState.record = record();
    runState.data = { ok: false, reason: "refused" };

    renderDialog();

    expect(screen.getByTestId("reconcile-refused")).toBeInTheDocument();
    expect(screen.getByTestId("reconcile-match")).toBeInTheDocument();
  });

  it("renders the answer beside its own copy when the record was not stored", () => {
    reconciliationState.record = record();
    runState.data = { ok: true, record: record(), stored: false };

    renderDialog();

    expect(screen.getByTestId("reconcile-not-stored")).toHaveTextContent(
      copy.notStored,
    );
    expect(screen.getByTestId("reconcile-match")).toBeInTheDocument();
  });

  it("runs the check only when the action is pressed", () => {
    reconciliationState.record = record();

    renderDialog();
    expect(runState.mutate).not.toHaveBeenCalled();

    fireEvent.click(screen.getByTestId("reconcile-run"));

    expect(runState.mutate).toHaveBeenCalledWith({ sourceId: SOURCE.id });
  });

  it("states each deposit line from the host entries against the stored rows", () => {
    reconciliationState.record = record({
      exchangeDeposits: [
        { id: "matched", amount: "10.00", currency: "USD" },
        { id: "missing", amount: "22.00", currency: "USD" },
        { id: "revalued", amount: "30.00", currency: "USD" },
        { id: "recurrencied", amount: "40.00", currency: "USD" },
      ],
    });
    reconciliationState.deposits = [
      {
        transactionId: "matched",
        occurredAt: 1_700_000_000_000,
        settlementCurrency: "USD",
        amountMinor: 1_000,
      },
      {
        transactionId: "revalued",
        occurredAt: 1_700_000_000_000,
        settlementCurrency: "USD",
        amountMinor: 2_900,
      },
      {
        transactionId: "recurrencied",
        occurredAt: 1_700_000_000_000,
        settlementCurrency: "EUR",
        amountMinor: 4_000,
      },
    ];

    renderDialog();

    expect(screen.getByTestId("reconcile-deposit-matched")).toHaveTextContent(
      "imported",
    );
    expect(
      screen.getByTestId("reconcile-deposit-notImported"),
    ).toHaveTextContent("not imported");
    expect(
      screen.getByTestId("reconcile-deposit-amountDiffers"),
    ).toHaveTextContent("$29.00");
    expect(
      screen.getByTestId("reconcile-deposit-currencyDiffers"),
    ).toHaveTextContent("EUR");
  });

  it("states a record that holds no completed deposit as none", () => {
    reconciliationState.record = record({ exchangeDeposits: [] });

    renderDialog();

    expect(screen.getByTestId("reconcile-deposits-none")).toHaveTextContent(
      copy.deposits.none,
    );
  });

  it("states its own copy when the last record cannot be read", () => {
    reconciliationState.status = "failed";

    renderDialog();

    expect(screen.getByTestId("reconcile-record-failed")).toHaveTextContent(
      copy.recordFailed,
    );
  });

  it("states its own copy when the check itself fails", () => {
    reconciliationState.record = record();
    runState.isError = true;

    renderDialog();

    expect(screen.getByTestId("reconcile-failed")).toHaveTextContent(
      copy.checkFailed,
    );
  });

  it("keeps the record lines inside the dialog body while the check button stays outside it", () => {
    reconciliationState.record = record({
      exchangeDeposits: [{ id: "matched", amount: "10.00", currency: "USD" }],
    });
    reconciliationState.deposits = [
      {
        transactionId: "matched",
        occurredAt: 1_700_000_000_000,
        settlementCurrency: "USD",
        amountMinor: 1_000,
      },
    ];

    renderDialog();

    expect(
      screen
        .getByTestId("reconcile-checked-at")
        .closest('[data-slot="dialog-body"]'),
    ).not.toBeNull();
    expect(screen.getByTestId("reconcile-checked-at")).toHaveTextContent(
      "2025",
    );
    expect(
      screen
        .getByTestId("reconcile-deposits")
        .closest('[data-slot="dialog-body"]'),
    ).not.toBeNull();
    expect(
      screen
        .getByTestId("reconcile-deposit-matched")
        .closest('[data-slot="dialog-body"]'),
    ).not.toBeNull();
    expect(screen.getByTestId("reconcile-deposit-matched")).toHaveTextContent(
      "imported",
    );
    expect(
      screen.getByTestId("reconcile-run").closest('[data-slot="dialog-body"]'),
    ).toBeNull();
    expect(screen.getByTestId("reconcile-run")).toHaveTextContent(copy.run);
  });

  it("states a record it could not read without claiming a check", () => {
    reconciliationState.status = "checking";

    renderDialog();

    expect(screen.getByTestId("reconcile-record-checking")).toHaveTextContent(
      copy.checkingRecord,
    );
  });
});
