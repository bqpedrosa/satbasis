import { render, screen } from "@testing-library/react";
import type { PortfolioSourceBreakdown } from "@zk-sats/core";
import { NextIntlClientProvider } from "next-intl";
import { describe, expect, it } from "vitest";
import messages from "../../../../messages/en.json";
import { PortfolioBreakdown } from "./portfolio-breakdown";

const row = (
  overrides: Partial<PortfolioSourceBreakdown>,
): PortfolioSourceBreakdown => ({
  sourceId: null,
  label: null,
  kind: "unknownBasis",
  sats: 0,
  valueMinor: 0,
  ...overrides,
});

const renderBreakdown = (breakdown: PortfolioSourceBreakdown[]) =>
  render(
    <NextIntlClientProvider locale="en" messages={messages}>
      <PortfolioBreakdown snapshot={{ breakdown, currency: "USD" }} />
    </NextIntlClientProvider>,
  );

describe("PortfolioBreakdown", () => {
  it("labels each bucket with the copy its kind owns", () => {
    renderBreakdown([
      row({
        kind: "wallet",
        sourceId: "src_cold",
        label: "Cold storage",
        sats: 600_000,
        valueMinor: 36_000,
      }),
      row({
        kind: "unknownSource",
        sourceId: "src_gone",
        label: "Old exchange",
        sats: 50_000,
        valueMinor: 3_075,
      }),
      row({
        kind: "unknownSource",
        sats: 20_000,
        valueMinor: 1_230,
      }),
      row({ sats: 30_000, valueMinor: 1_845 }),
    ]);

    expect(screen.getAllByRole("listitem")).toHaveLength(4);
    expect(screen.getByText("Cold storage")).toBeInTheDocument();
    expect(
      screen.getByText("Old exchange (removed source)"),
    ).toBeInTheDocument();
    expect(screen.queryByText("Old exchange")).toBeNull();
    expect(screen.getByText("Unknown source")).toBeInTheDocument();
    expect(screen.getAllByText("Unknown basis")).toHaveLength(1);
  });

  it("prints each row's sats and value in its own unit", () => {
    renderBreakdown([
      row({
        kind: "manual",
        sourceId: "src_manual",
        label: "Bought OTC",
        sats: 30_000,
        valueMinor: 1_845,
      }),
    ]);

    expect(screen.getByText("Bought OTC")).toBeInTheDocument();
    expect(screen.getByText("30,000 sats")).toBeInTheDocument();
    expect(screen.getByText("$18.45")).toBeInTheDocument();
  });

  it("never prints the unknown-basis copy over a recorded basis", () => {
    renderBreakdown([
      row({
        kind: "strike",
        sourceId: "src_strike",
        label: "Strike",
        sats: 1_000_000,
        valueMinor: 61_500,
      }),
    ]);

    expect(screen.getByText("Strike")).toBeInTheDocument();
    expect(screen.queryByText("Unknown basis")).toBeNull();
    expect(screen.queryByText("Unknown source")).toBeNull();
  });

  it("renders nothing for an empty breakdown", () => {
    renderBreakdown([]);

    expect(screen.queryAllByRole("listitem")).toEqual([]);
    expect(screen.getByText("Breakdown by source")).toBeInTheDocument();
  });
});
