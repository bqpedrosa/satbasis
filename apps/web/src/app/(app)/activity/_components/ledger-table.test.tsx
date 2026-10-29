import { render, screen, within } from "@testing-library/react";
import type { LedgerEvent } from "@zk-sats/core";
import { makeConsolidationChain } from "@zk-sats/core/fixtures";
import { NextIntlClientProvider } from "next-intl";
import { describe, expect, it, vi } from "vitest";
import { makeDemoLedgerEvents } from "@/mocks";
import messages from "../../../../../messages/en.json";
import {
  groupMovement,
  pendingOutflowEvent,
} from "../../../../test/ledger-helpers";
import { buildLedgerMovements } from "../_lib/activity";
import { LedgerTable } from "./ledger-table";

const renderTable = (
  events: LedgerEvent[] = makeDemoLedgerEvents(),
  groups: Parameters<typeof buildLedgerMovements>[1] = [],
  onSelect = vi.fn(),
) => {
  const movements = buildLedgerMovements(events, groups);

  render(
    <NextIntlClientProvider locale="en" messages={messages}>
      <LedgerTable
        movements={movements}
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
