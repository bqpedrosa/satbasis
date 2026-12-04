import { render, screen, within } from "@testing-library/react";
import type { LedgerEvent, Source } from "@zk-sats/core";
import {
  makeConsolidationChain,
  makeDemoSources,
} from "@zk-sats/core/fixtures";
import { NextIntlClientProvider } from "next-intl";
import { describe, expect, it, vi } from "vitest";
import { makeDemoLedgerEvents, makeLedgerEvent } from "@/mocks";
import messages from "../../../../../messages/en.json";
import {
  groupMovement,
  pendingInflowEvent,
  pendingOutflowEvent,
  receiptWithoutAmount,
} from "../../../../test/ledger-helpers";
import { buildLedgerMovements } from "../_lib/activity";
import { LedgerTable } from "./ledger-table";

const renderTable = (
  events: LedgerEvent[] = makeDemoLedgerEvents(),
  groups: Parameters<typeof buildLedgerMovements>[1] = [],
  onSelect = vi.fn(),
  storedSources: readonly Source[] | null = makeDemoSources(),
) => {
  const movements = buildLedgerMovements(events, groups);

  render(
    <NextIntlClientProvider locale="en" messages={messages}>
      <LedgerTable
        movements={movements}
        storedSources={storedSources}
        order="desc"
        onToggleOrder={() => undefined}
        onSelect={onSelect}
      />
    </NextIntlClientProvider>,
  );

  return { movements, onSelect };
};

const rowOf = (
  movements: ReturnType<typeof buildLedgerMovements>,
  id: string,
) => {
  const row =
    screen.getAllByTestId("activity-row")[
      movements.findIndex((movement) => movement.event.id === id)
    ];

  if (row === undefined) {
    throw new Error(`the table must render a row for ${id}`);
  }

  return row;
};

describe("LedgerTable", () => {
  it("renders one row per movement across the six columns", () => {
    const { movements } = renderTable();

    expect(screen.getAllByTestId("activity-row")).toHaveLength(
      movements.length,
    );
    expect(
      screen.getByRole("columnheader", { name: "Source" }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("columnheader", { name: "BTC amount" }),
    ).toBeInTheDocument();
  });

  it("reads each pairing state as its own copy", () => {
    const { movements } = renderTable([
      ...makeDemoLedgerEvents(),
      pendingOutflowEvent(makeDemoLedgerEvents()),
    ]);

    expect(rowOf(movements, "evt_transfer_out_paired")).toHaveTextContent(
      "Paired",
    );
    expect(rowOf(movements, "evt_transfer_out_paired")).not.toHaveTextContent(
      "Unpaired",
    );
    expect(rowOf(movements, "evt_transfer_out_unpaired")).toHaveTextContent(
      "Unpaired",
    );
    expect(rowOf(movements, "evt_transfer_out_pending")).toHaveTextContent(
      "Awaiting pairing",
    );
    expect(rowOf(movements, "evt_transfer_out_pending")).not.toHaveTextContent(
      "Unpaired",
    );
  });

  it("renders a dismissed transfer's own badge", () => {
    const events = makeDemoLedgerEvents();
    const unpairedOut = events.find(
      (event) => event.id === "evt_transfer_out_unpaired",
    );

    if (unpairedOut?.type !== "selfTransferOut") {
      throw new Error("the fixture must carry an unpaired outflow");
    }

    const { movements } = renderTable([
      ...events,
      {
        ...unpairedOut,
        id: "evt_transfer_out_dismissed",
        pairingStatus: "dismissed",
      },
    ]);
    const row = rowOf(movements, "evt_transfer_out_dismissed");

    expect(row).toHaveTextContent("Dismissed");
    expect(within(row).queryByText("Unpaired")).toBeNull();
  });

  it("reads a declared outflow as its own badge", () => {
    const declared: LedgerEvent = {
      ...pendingOutflowEvent(makeDemoLedgerEvents()),
      pairingStatus: "disposed",
    } as LedgerEvent;
    const { movements } = renderTable([...makeDemoLedgerEvents(), declared]);
    const row = rowOf(movements, declared.id);

    expect(row).toHaveTextContent("Disposed");
    expect(row).not.toHaveTextContent("Paired");
    expect(row).not.toHaveTextContent("Awaiting pairing");
    expect(row).not.toHaveTextContent("Unpaired");
  });

  it("claims no pairing state for a row that is not a transfer", () => {
    const { movements } = renderTable();
    const acquisition = movements.find(
      (movement) => movement.event.type === "acquisition",
    );

    if (acquisition === undefined) {
      throw new Error("the fixture must carry an acquisition");
    }

    const row = rowOf(movements, acquisition.event.id);

    expect(acquisition.pairingStatus).toBeNull();
    expect(within(row).queryByText("Paired")).toBeNull();
    expect(within(row).queryByText("Awaiting pairing")).toBeNull();
    expect(within(row).queryByText("Unpaired")).toBeNull();
  });

  it("reads a group member as paired beside its group", () => {
    const { events, group } = groupMovement(makeConsolidationChain());
    const { movements } = renderTable(events, [group]);
    const outflowId = group.outflowEventIds[0];

    if (outflowId === undefined) {
      throw new Error("the group must carry an outflow");
    }

    const row = rowOf(movements, outflowId);

    expect(row).toHaveTextContent("Grouped");
    expect(row).toHaveTextContent("Paired");
    expect(within(row).queryByText("Unpaired")).toBeNull();
  });

  it("opens a movement from its keyboard trigger", () => {
    const { onSelect } = renderTable();

    screen.getAllByTestId("activity-row-open")[0]?.click();

    expect(onSelect).toHaveBeenCalledTimes(1);
  });
});

const sourceCellOf = (row: HTMLElement): HTMLElement => {
  const cell = within(row).getAllByRole("cell").at(-1);

  if (cell === undefined) {
    throw new Error("the row must render a source cell");
  }

  return cell;
};

describe("LedgerTable source cell", () => {
  it("marks a row whose source is gone and leaves a live source unqualified", () => {
    const gone = makeLedgerEvent({
      id: "evt_source_gone",
      description: "Seeded from a vanished account",
      sourceId: "src_gone",
      sourceLabel: "Strike",
    });
    const { movements } = renderTable([...makeDemoLedgerEvents(), gone]);

    expect(sourceCellOf(rowOf(movements, "evt_source_gone"))).toHaveTextContent(
      "Strike (removed source)",
    );
    expect(sourceCellOf(rowOf(movements, "evt_buy_1"))).toHaveTextContent(
      "Strike",
    );
    expect(sourceCellOf(rowOf(movements, "evt_buy_1"))).not.toHaveTextContent(
      "removed source",
    );
  });

  it("keeps the remembered label when the stored source was renamed", () => {
    const renamed = makeDemoSources().map((source) =>
      source.id === "src_strike"
        ? { ...source, label: "Renamed Strike" }
        : source,
    );
    const { movements } = renderTable(
      makeDemoLedgerEvents(),
      [],
      vi.fn(),
      renamed,
    );

    expect(sourceCellOf(rowOf(movements, "evt_buy_1"))).toHaveTextContent(
      "Strike",
    );
    expect(sourceCellOf(rowOf(movements, "evt_buy_1"))).not.toHaveTextContent(
      "Renamed Strike",
    );
  });

  it("leaves a row with no recorded source id unqualified", () => {
    const { movements } = renderTable([
      ...makeDemoLedgerEvents(),
      makeLedgerEvent({
        id: "evt_source_absent",
        sourceId: null,
        sourceLabel: "Strike",
      }),
    ]);

    expect(
      sourceCellOf(rowOf(movements, "evt_source_absent")),
    ).toHaveTextContent("Strike");
    expect(
      sourceCellOf(rowOf(movements, "evt_source_absent")),
    ).not.toHaveTextContent("removed source");
  });

  it("marks nothing while the stored sources are unknown", () => {
    const gone = makeLedgerEvent({
      id: "evt_source_gone",
      description: "Seeded from a vanished account",
      sourceId: "src_gone",
      sourceLabel: "Strike",
    });
    const { movements } = renderTable(
      [...makeDemoLedgerEvents(), gone],
      [],
      vi.fn(),
      null,
    );

    expect(sourceCellOf(rowOf(movements, "evt_source_gone"))).toHaveTextContent(
      "Strike",
    );
    expect(
      sourceCellOf(rowOf(movements, "evt_source_gone")),
    ).not.toHaveTextContent("removed source");
  });

  it("marks each side of a pair on its own", () => {
    const events = makeDemoLedgerEvents().map((event) =>
      event.id === "evt_transfer_out_paired"
        ? { ...event, sourceId: "src_gone" }
        : event,
    );
    const { movements } = renderTable(events);

    expect(
      sourceCellOf(rowOf(movements, "evt_transfer_out_paired")),
    ).toHaveTextContent("Strike (removed source) → Cold storage");
  });

  it("leaves a pair of two live sources unqualified", () => {
    const { movements } = renderTable();

    expect(
      sourceCellOf(rowOf(movements, "evt_transfer_out_paired")),
    ).toHaveTextContent("Strike → Cold storage");
  });
});

describe("LedgerTable amount cell", () => {
  it("reads a recorded zero as a zero in the settlement currency", () => {
    const zeroPurchase = makeLedgerEvent({
      id: "evt_purchase_zero",
      amountMinor: 0,
    });
    const { movements } = renderTable([
      ...makeDemoLedgerEvents(),
      zeroPurchase,
    ]);

    expect(rowOf(movements, "evt_purchase_zero")).toHaveTextContent("€0.00");
    expect(rowOf(movements, "evt_receipt_unknown")).toHaveTextContent("€0.00");
    expect(rowOf(movements, "evt_receipt_unknown")).not.toHaveTextContent("—");
  });

  it("reads an amount no source recorded as no amount", () => {
    const events = makeDemoLedgerEvents();
    const receipt = receiptWithoutAmount(events);
    const { movements } = renderTable([...events, receipt]);

    expect(rowOf(movements, receipt.id)).toHaveTextContent("—");
    expect(rowOf(movements, receipt.id)).not.toHaveTextContent("€");
  });

  it.each([
    "evt_transfer_out_pending",
    "evt_transfer_out_paired",
    "evt_transfer_out_unpaired",
    "evt_transfer_in_pending",
    "evt_transfer_in_unpaired",
  ])("reads a transfer's absent amount as no amount (%s)", (id) => {
    const events = makeDemoLedgerEvents();
    const { movements } = renderTable([
      ...events,
      pendingOutflowEvent(events),
      pendingInflowEvent(events),
    ]);

    expect(rowOf(movements, id)).toHaveTextContent("—");
  });

  it("reads a paired inflow's absent amount on its pair's row, with no row of its own", () => {
    const { movements } = renderTable();

    expect(rowOf(movements, "evt_transfer_out_paired")).toHaveTextContent("—");
    expect(
      movements.some(
        (movement) => movement.event.id === "evt_transfer_in_paired",
      ),
    ).toBe(false);
  });
});
