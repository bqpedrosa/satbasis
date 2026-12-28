import type { PortfolioSourceBreakdown } from "@satbasis/core";
import { fireEvent, render, screen, within } from "@testing-library/react";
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
  currency: "USD",
  sats: 0,
  valueMinor: 0,
  unknownBasisSats: 0,
  unknownBasisValueMinor: 0,
  unknownBasisOriginEventIds: [],
  uncountedSats: 0,
  observedSats: null,
  checkedAt: null,
  ...overrides,
});

const renderBreakdown = (
  breakdown: PortfolioSourceBreakdown[],
  mobile = false,
) =>
  render(
    <NextIntlClientProvider locale="en" messages={messages}>
      <PortfolioBreakdown snapshot={{ breakdown }} mobile={mobile} />
    </NextIntlClientProvider>,
  );

const CHECKED_AT = Date.UTC(2024, 1, 20, 15, 30);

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
    expect(screen.queryByText(/with no recorded basis/)).toBeNull();
  });

  it("calls out the basis-less portion inside a mixed source's row", () => {
    renderBreakdown([
      row({
        kind: "strike",
        sourceId: "src_strike",
        label: "Strike",
        sats: 1_400_000,
        valueMinor: 84_000,
        unknownBasisSats: 400_000,
        unknownBasisValueMinor: 24_000,
        unknownBasisOriginEventIds: ["evt_unpriced"],
      }),
    ]);

    expect(screen.queryByText(/evt_unpriced/)).toBeNull();
    expect(screen.getByText("Strike")).toBeInTheDocument();
    expect(screen.getByText("1,400,000 sats")).toBeInTheDocument();
    expect(
      screen.getByText("400,000 sats with no recorded basis · $240.00"),
    ).toBeInTheDocument();
  });

  it("renders a basis-less-only source under its label with the callout", () => {
    renderBreakdown([
      row({
        kind: "wallet",
        sourceId: "src_cold",
        label: "Cold storage",
        sats: 700,
        valueMinor: 42,
        unknownBasisSats: 700,
        unknownBasisValueMinor: 42,
        unknownBasisOriginEventIds: ["evt_cold_origin"],
      }),
    ]);

    expect(screen.getByText("Cold storage")).toBeInTheDocument();
    expect(
      screen.getByText("700 sats with no recorded basis · $0.42"),
    ).toBeInTheDocument();
    expect(screen.queryByText("Unknown basis")).toBeNull();
  });

  it("prints each row in its own currency, portion included", () => {
    renderBreakdown([
      row({
        kind: "strike",
        sourceId: "src_eur",
        label: "Euro account",
        currency: "EUR",
        sats: 150_000,
        valueMinor: 7_500,
        unknownBasisSats: 50_000,
        unknownBasisValueMinor: 2_500,
        unknownBasisOriginEventIds: ["evt_eur_origin"],
      }),
      row({
        kind: "manual",
        sourceId: "src_card",
        label: "Card account",
        currency: "USD",
        sats: 200_000,
        valueMinor: 12_000,
      }),
    ]);

    expect(screen.getByText("€75.00")).toBeInTheDocument();
    expect(
      screen.getByText("50,000 sats with no recorded basis · €25.00"),
    ).toBeInTheDocument();
    expect(screen.getByText("$120.00")).toBeInTheDocument();
  });

  it("breakdown row shows derived beside observed with the check date", () => {
    renderBreakdown([
      row({
        kind: "strike",
        sourceId: "src_strike",
        label: "Strike",
        sats: 1_000_000,
        valueMinor: 61_500,
        observedSats: 900_000,
        checkedAt: CHECKED_AT,
      }),
      row({
        kind: "wallet",
        sourceId: "src_cold",
        label: "Cold storage",
        sats: 30_000,
        valueMinor: 1_845,
      }),
    ]);

    expect(screen.getByText("1,000,000 sats (canonical)")).toBeInTheDocument();
    expect(screen.getByText(/Observed 900,000 sats/)).toBeInTheDocument();
    expect(screen.getByTestId("portfolio-breakdown")).toHaveTextContent("2024");
    expect(
      screen.getByText("Cold storage").closest("li"),
    ).not.toHaveTextContent("Observed");
  });

  it("breakdown row primary figure is the counted amount", () => {
    renderBreakdown([
      row({
        kind: "strike",
        sourceId: "src_strike",
        label: "Strike",
        sats: 800_000,
        valueMinor: 48_000,
        uncountedSats: 700_000,
        observedSats: 800_000,
        checkedAt: CHECKED_AT,
      }),
      row({
        kind: "wallet",
        sourceId: "src_cold",
        label: "Cold storage",
        sats: 700_000,
        valueMinor: 42_000,
      }),
    ]);

    expect(screen.getByText("800,000 sats (counted)")).toBeInTheDocument();
    expect(screen.getByText("$480.00")).toBeInTheDocument();
    expect(screen.getByText("$420.00")).toBeInTheDocument();
    expect(screen.getByText("700,000 sats not counted")).toBeInTheDocument();
    expect(screen.getByText(/Observed 800,000 sats/)).toBeInTheDocument();
    expect(screen.queryByText(/canonical/)).toBeNull();
    expect(
      screen.getByText("Strike").closest("li")?.textContent?.match(/\$/g),
    ).toHaveLength(1);
  });

  it("breakdown row without a reconciliation shows derived only", () => {
    renderBreakdown([
      row({
        kind: "strike",
        sourceId: "src_strike",
        label: "Strike",
        sats: 30_000,
        valueMinor: 1_845,
      }),
    ]);

    expect(screen.getByText("30,000 sats")).toBeInTheDocument();
    expect(screen.queryByText(/Observed/)).toBeNull();
    expect(screen.queryByText(/canonical/)).toBeNull();
    expect(screen.queryByText(/checked/)).toBeNull();
  });

  it("breakdown row shows no observed fiat beside the derived value", () => {
    renderBreakdown([
      row({
        kind: "strike",
        sourceId: "src_strike",
        label: "Strike",
        sats: 1_000_000,
        valueMinor: 61_500,
        observedSats: 900_000,
        checkedAt: CHECKED_AT,
      }),
    ]);

    expect(screen.getByText("$615.00")).toBeInTheDocument();
    expect(screen.queryByText("$553.50")).toBeNull();
    expect(
      screen.getByText("Strike").closest("li")?.textContent?.match(/\$/g),
    ).toHaveLength(1);
  });

  it("a dormant record still shows its observed figure with its check date", () => {
    renderBreakdown([
      row({
        kind: "strike",
        sourceId: "src_strike",
        label: "Strike",
        sats: 1_000_000,
        valueMinor: 61_500,
        observedSats: 900_000,
        checkedAt: Date.UTC(2020, 0, 1, 12),
      }),
    ]);

    expect(screen.getByText(/Observed 900,000 sats/)).toBeInTheDocument();
    expect(screen.getByTestId("portfolio-breakdown")).toHaveTextContent("2020");
  });

  it("shows derived only when the observed pair is split", () => {
    renderBreakdown([
      row({
        kind: "strike",
        sourceId: "src_strike",
        label: "Strike",
        sats: 1_000_000,
        valueMinor: 61_500,
        observedSats: 900_000,
        checkedAt: null,
      }),
      row({
        kind: "wallet",
        sourceId: "src_cold",
        label: "Cold storage",
        sats: 30_000,
        valueMinor: 1_845,
        observedSats: null,
        checkedAt: CHECKED_AT,
      }),
    ]);

    expect(screen.getByText("1,000,000 sats")).toBeInTheDocument();
    expect(screen.getByText("30,000 sats")).toBeInTheDocument();
    expect(screen.queryByText(/Observed/)).toBeNull();
    expect(screen.queryByText(/canonical/)).toBeNull();
  });

  it("links the no-recorded-basis subline to Activity with the row origin ids and the basis filter (C7)", () => {
    renderBreakdown([
      row({
        kind: "strike",
        sourceId: "src_strike",
        label: "Strike",
        sats: 1_400_000,
        valueMinor: 84_000,
        unknownBasisSats: 400_000,
        unknownBasisValueMinor: 24_000,
        unknownBasisOriginEventIds: ["evt_one", "evt/two"],
      }),
    ]);

    const link = screen.getByRole("link", {
      name: "400,000 sats with no recorded basis · $240.00",
    });

    expect(link).toHaveAttribute(
      "href",
      "/activity?ids=evt_one&ids=evt%2Ftwo&basis=noRecordedBasis",
    );
  });

  it("renders no link where the portion is zero or the origin ids are empty, and none on the residual or unknown-source rows (C7, C8)", () => {
    renderBreakdown([
      row({
        kind: "strike",
        sourceId: "src_strike",
        label: "Strike",
        sats: 1_000_000,
        valueMinor: 61_500,
      }),
      row({
        kind: "unknownSource",
        sourceId: "src_gone",
        label: "Old exchange",
        sats: 50_000,
        valueMinor: 3_075,
        unknownBasisOriginEventIds: [],
      }),
      row({
        sats: 30_000,
        valueMinor: 1_845,
        unknownBasisSats: 30_000,
        unknownBasisValueMinor: 1_845,
        unknownBasisOriginEventIds: ["evt_residual"],
      }),
    ]);

    expect(screen.queryAllByRole("link")).toEqual([]);
    expect(screen.queryByText(/with no recorded basis/)).toBeNull();
    expect(screen.queryByText(/evt_residual/)).toBeNull();
  });

  it("renders nothing for an empty breakdown", () => {
    renderBreakdown([]);

    expect(screen.queryAllByRole("listitem")).toEqual([]);
    expect(screen.getByText("Breakdown by source")).toBeInTheDocument();
  });

  it("collapses below md into a row stating the source count and expands to the existing rows", () => {
    renderBreakdown(
      [
        row({
          kind: "strike",
          sourceId: "src_strike",
          label: "Strike",
          sats: 1_400_000,
          valueMinor: 84_000,
          unknownBasisSats: 400_000,
          unknownBasisValueMinor: 24_000,
          unknownBasisOriginEventIds: ["evt_one", "evt/two"],
        }),
        row({ kind: "unknownSource", sats: 20_000, valueMinor: 1_230 }),
      ],
      true,
    );

    const toggle = screen.getByTestId("breakdown-disclosure");
    const region = screen.getByTestId("breakdown-disclosure-region");

    expect(toggle).toHaveAttribute("aria-expanded", "false");
    expect(toggle).toHaveAttribute("aria-controls", region.id);
    expect(toggle).toHaveTextContent("2 sources");
    expect(region).not.toBeVisible();
    expect(within(region).getByText("Strike")).toBeInTheDocument();
    expect(
      within(region).getByText("400,000 sats with no recorded basis · $240.00"),
    ).toBeInTheDocument();

    fireEvent.click(toggle);

    expect(toggle).toHaveAttribute("aria-expanded", "true");
    expect(region).toBeVisible();
    expect(within(region).getAllByRole("listitem")).toHaveLength(2);
    expect(
      within(region).getByRole("link", {
        name: "400,000 sats with no recorded basis · $240.00",
      }),
    ).toHaveAttribute(
      "href",
      "/activity?ids=evt_one&ids=evt%2Ftwo&basis=noRecordedBasis",
    );
  });

  it("renders the desktop card and no disclosure row from md", () => {
    renderBreakdown([
      row({
        kind: "wallet",
        sourceId: "src_cold",
        label: "Cold storage",
        sats: 600_000,
        valueMinor: 36_000,
      }),
    ]);

    expect(
      screen.queryByTestId("breakdown-disclosure"),
    ).not.toBeInTheDocument();
    expect(screen.getByTestId("portfolio-breakdown")).toBeVisible();
    expect(screen.getByText("Cold storage")).toBeVisible();
  });

  it("reads the disclosure row label and summary from the message catalogue", () => {
    render(
      <NextIntlClientProvider
        locale="en"
        messages={{
          ...messages,
          Portfolio: {
            ...messages.Portfolio,
            breakdownTitle: "rows-title",
            breakdownSummary: "rows-{count}",
          },
        }}
      >
        <PortfolioBreakdown
          snapshot={{ breakdown: [row({ kind: "unknownBasis" })] }}
          mobile
        />
      </NextIntlClientProvider>,
    );

    const toggle = screen.getByTestId("breakdown-disclosure");

    expect(toggle).toHaveTextContent("rows-title");
    expect(toggle).toHaveTextContent("rows-1");
  });
});
