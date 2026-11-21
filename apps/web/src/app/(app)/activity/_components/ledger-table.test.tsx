import { render, screen } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { describe, expect, it, vi } from "vitest";
import { makeDemoLedgerEvents } from "@/mocks";
import messages from "../../../../../messages/en.json";
import { buildLedgerMovements } from "../_lib/activity";
import { LedgerTable } from "./ledger-table";

const renderTable = (onSelect = vi.fn()) => {
  const events = makeDemoLedgerEvents();
  const movements = buildLedgerMovements(events);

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

  it("marks paired and unpaired movements differently", () => {
    renderTable();

    expect(screen.getAllByText("Paired").length).toBeGreaterThan(0);
    expect(screen.getAllByText("Unpaired")).toHaveLength(2);
  });

  it("opens a movement from its keyboard trigger", () => {
    const { onSelect } = renderTable();

    screen.getAllByTestId("activity-row-open")[0]?.click();

    expect(onSelect).toHaveBeenCalledTimes(1);
  });
});
