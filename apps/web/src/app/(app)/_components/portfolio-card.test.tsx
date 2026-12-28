import type {
  FxSeries,
  LedgerEvent,
  PriceSeries,
  RangeValue,
  ReconciliationRecord,
  Source,
  StatementRecord,
} from "@satbasis/core";
import { fireEvent, render, screen, within } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { describe, expect, it, vi } from "vitest";
import {
  derivePortfolioSnapshot,
  formatDate,
  formatFiat,
  formatSats,
} from "@/lib";
import { makeLedgerEvent, makePricePoint, makePriceSeries } from "@/mocks";
import messages from "../../../../messages/en.json";
import { PortfolioCard } from "./portfolio-card";

const DAY_MS = 86_400_000;
const JANUARY_1 = Date.UTC(2024, 0, 1);
const JANUARY_10 = JANUARY_1 + 9 * DAY_MS;
const JANUARY_20 = JANUARY_1 + 19 * DAY_MS;
const FEBRUARY_20 = Date.UTC(2024, 1, 20);
const FEBRUARY_29 = Date.UTC(2024, 1, 29);
const MARCH_5 = Date.UTC(2024, 2, 5);
const BEFORE_PRICE_START = Date.UTC(2023, 11, 1);
const NOW = FEBRUARY_29 + 3_600_000;
const FRESHNESS_TIME_FORMAT: Intl.DateTimeFormatOptions = {
  dateStyle: "medium",
  timeStyle: "short",
};
const HEAD_TIME = formatDate(FEBRUARY_29, "en", FRESHNESS_TIME_FORMAT);
const AT_PAR_FX: FxSeries = {
  baseCurrency: "EUR",
  quoteCurrency: "USD",
  points: [{ timestamp: JANUARY_1, rate: 1 }],
};

const realisedCatalogue = {
  ...messages,
  Portfolio: {
    ...messages.Portfolio,
    realisedTitle: "realised-title",
    realisedWithheld: "realised-held {currencies}",
    notComputed: "nothing-computed",
    realisedCost: "realised-cost {basis}",
    realisedUnbacked: "realised-unbacked {sats}",
  },
};

const recorded = (
  occurredAt = JANUARY_10,
  sats = 1_000_000,
  amountMinor = 20_000,
  settlementCurrency = "USD",
): LedgerEvent =>
  makeLedgerEvent({
    id: `evt_recorded_${occurredAt}`,
    occurredAt,
    settlementCurrency,
    sats,
    amountMinor,
  });

const unknownBasis = (occurredAt: number, sats: number): LedgerEvent => ({
  ...makeLedgerEvent({
    id: `evt_unknown_${occurredAt}`,
    occurredAt,
    settlementCurrency: "USD",
    sats,
  }),
  type: "unknownBasisAcquisition" as const,
  amountMinor: null,
  basisProvenance: "unknown" as const,
});

const disposal = (
  occurredAt: number,
  sats: number,
  amountMinor: number,
  settlementCurrency = "USD",
): LedgerEvent => ({
  ...makeLedgerEvent({
    id: `evt_sale_${occurredAt}`,
    occurredAt,
    settlementCurrency,
    sats,
    amountMinor,
  }),
  type: "disposal" as const,
});

const unpairedOutflow = (
  occurredAt: number,
  sats: number,
  settlementCurrency = "USD",
): LedgerEvent => ({
  ...makeLedgerEvent({
    id: `evt_outflow_${occurredAt}`,
    occurredAt,
    settlementCurrency,
    sats,
  }),
  type: "selfTransferOut" as const,
  pairingStatus: "unpaired" as const,
  pairedEventId: null,
});

type RenderOptions = {
  range?: RangeValue;
  mobile?: boolean;
  prices?: PriceSeries;
  now?: number;
  catalogue?: typeof messages;
  fx?: FxSeries;
  sources?: Source[];
  reconciliations?: ReconciliationRecord[];
  statements?: StatementRecord[];
};

const renderCard = (
  events: readonly LedgerEvent[],
  {
    range = "ALL",
    mobile = false,
    prices = makePriceSeries(),
    now = NOW,
    catalogue = messages,
    fx,
    sources = [],
    reconciliations,
    statements,
  }: RenderOptions = {},
) => {
  const snapshot = derivePortfolioSnapshot(
    {
      events,
      prices,
      fx,
      groups: [],
      sources,
      reconciliations,
      statements,
      chainState: [],
      unlinkedOutputs: [],
    },
    now,
  );

  const tree = (nextRange: RangeValue) => (
    <NextIntlClientProvider locale="en" messages={catalogue}>
      <PortfolioCard snapshot={snapshot} range={nextRange} mobile={mobile} />
    </NextIntlClientProvider>
  );

  const { rerender } = render(tree(range));

  return {
    snapshot,
    rerender: (nextRange: RangeValue) => rerender(tree(nextRange)),
  };
};

describe("PortfolioCard", () => {
  it("renders every fiat figure in the snapshot's currency", () => {
    const { snapshot } = renderCard(
      [recorded(JANUARY_10, 1_000_000, 20_000, "EUR")],
      {
        prices: makePriceSeries({
          currency: "EUR",
          points: [makePricePoint(FEBRUARY_29, 61_500)],
        }),
      },
    );

    expect(snapshot.currency).toBe("EUR");
    expect(screen.getByTestId("portfolio-value")).toHaveTextContent("€615.00");
    expect(screen.getByTestId("portfolio-cost-basis")).toHaveTextContent(
      "€200.00",
    );
    expect(screen.getByTestId("portfolio-gain")).toHaveTextContent("€415.00");
  });
  it("shows no estimated total under the price while the split stays visible", () => {
    const { snapshot } = renderCard([
      recorded(),
      unknownBasis(JANUARY_10, 200_000),
    ]);

    expect(snapshot.coverage.estimatedSats).toBe(200_000);
    expect(snapshot.coverage.estimatedBasisMinor).toBe(12_050);
    expect(screen.queryByTestId("portfolio-coverage")).not.toBeInTheDocument();
    expect(
      screen.queryByTestId("portfolio-estimated-by-source"),
    ).not.toBeInTheDocument();
    expect(
      screen.getByTestId("portfolio-cost-basis-estimated"),
    ).toHaveTextContent("$120.50");
    expect(screen.getByTestId("portfolio-display-valuation")).toBeVisible();
  });

  it("renders no caption when the whole basis is known", () => {
    const { snapshot } = renderCard([recorded()]);

    expect(snapshot.coverage.estimatedSats).toBe(0);
    expect(snapshot.coverage.estimatedBasisMinor).toBe(0);
    expect(snapshot.coverage.unknownSats).toBe(0);
    expect(screen.queryByTestId("portfolio-coverage")).not.toBeInTheDocument();
  });

  it("captions sats whose basis is unknown and not estimated", () => {
    const { snapshot } = renderCard([
      recorded(),
      unknownBasis(BEFORE_PRICE_START, 400_000),
    ]);

    expect(snapshot.coverage.estimatedSats).toBe(0);
    expect(snapshot.coverage.estimatedBasisMinor).toBe(0);
    expect(snapshot.coverage.unknownSats).toBe(400_000);

    const caption = screen.getByTestId("portfolio-coverage");

    expect(caption).toHaveTextContent(
      formatSats(snapshot.coverage.unknownSats, "en"),
    );
    expect(caption).toHaveTextContent("400,000 sats with no known basis");
    expect(caption.children).toHaveLength(1);
  });

  it("keeps the coverage caption when a foreign lot has no FX rate", () => {
    const { snapshot } = renderCard([
      recorded(JANUARY_10, 1_000_000, 20_000, "EUR"),
      unknownBasis(JANUARY_20, 200_000),
    ]);

    expect(snapshot.comparability.kind).toBe("notComparable");
    expect(snapshot.gain?.valueMinor).toBe(73_800);
    expect(snapshot.gain?.costBasisMinor).toBe(12_100);
    expect(snapshot.gain?.gainMinor).toBe(61_700);
    expect(snapshot.gain?.btcComponentMinor).toBe(200);
    expect(snapshot.gain?.fxImpactMinor).toBe(61_500);
    expect(snapshot.coverage.unknownSats).toBe(1_000_000);
    expect(screen.getByTestId("portfolio-gain")).toHaveTextContent("+$617.00");
    expect(screen.queryByTestId("portfolio-currency")).not.toBeInTheDocument();
    const caption = screen.getByTestId("portfolio-coverage");

    expect(caption).toHaveTextContent("1,000,000 sats with no known basis");
    expect(caption.children).toHaveLength(1);
  });

  it("keeps the gain and the range change in separate labelled boxes", () => {
    renderCard([recorded()]);

    const gainBox = screen.getByTestId("portfolio-gain").parentElement;
    const changeBox = screen.getByTestId("portfolio-change").parentElement;

    expect(gainBox).toHaveTextContent("Gain vs cost basis");
    expect(gainBox).not.toHaveTextContent("Change over range");
    expect(changeBox).toHaveTextContent("Change over range");
    expect(changeBox).not.toHaveTextContent("Gain vs cost basis");
  });

  it("moves the range change and leaves the gain when the range changes", () => {
    const { rerender } = renderCard([
      recorded(),
      recorded(FEBRUARY_20, 500_000, 15_000),
    ]);

    const gainBefore = screen.getByTestId("portfolio-gain").textContent;
    const changeBefore = screen.getByTestId("portfolio-change").textContent;

    rerender("1W");

    expect(screen.getByTestId("portfolio-gain").textContent).toBe(gainBefore);
    expect(screen.getByTestId("portfolio-change").textContent).not.toBe(
      changeBefore,
    );
  });

  it("keeps the change box's insufficient-data label", () => {
    renderCard([recorded(FEBRUARY_29)], {
      range: "1D",
      prices: makePriceSeries({
        points: [makePricePoint(FEBRUARY_29, 61_500)],
      }),
    });

    expect(screen.getByTestId("portfolio-change-empty")).toHaveTextContent(
      "Not enough data for this range.",
    );
    expect(screen.queryByTestId("portfolio-change")).not.toBeInTheDocument();
  });

  it("renders the gain of a foreign-currency log with no FX series", () => {
    renderCard([recorded(JANUARY_10, 1_000_000, 20_000, "EUR")]);

    const gainBox = screen.getByTestId("portfolio-gain").parentElement;

    expect(gainBox).toHaveTextContent("$615.00");
    expect(gainBox).toHaveTextContent("%");
    expect(screen.getByTestId("portfolio-gain")).toHaveTextContent("+$615.00");
    expect(screen.queryByTestId("portfolio-currency")).not.toBeInTheDocument();
  });

  it("renders no currency message on a mixed-currency log", () => {
    const { snapshot } = renderCard([
      recorded(JANUARY_10, 1_000_000, 20_000, "EUR"),
      recorded(FEBRUARY_20, 500_000, 15_000, "USD"),
    ]);

    expect(snapshot.comparability).toEqual({
      kind: "notComparable",
      displayCurrency: "USD",
      currenciesPresent: ["EUR", "USD"],
    });
    expect(screen.queryByTestId("portfolio-currency")).not.toBeInTheDocument();
    expect(screen.getByTestId("portfolio-gain")).toHaveTextContent("+$");
  });

  it("renders no currency message on a comparable log", () => {
    renderCard([recorded()]);

    expect(screen.queryByTestId("portfolio-currency")).not.toBeInTheDocument();
  });

  it("renders only the remaining lots' basis when currencies differ", () => {
    const { snapshot } = renderCard([
      recorded(JANUARY_10, 1_000_000, 20_000, "EUR"),
      unknownBasis(JANUARY_20, 200_000),
    ]);
    const head = snapshot.points.at(-1);

    if (head === undefined) {
      throw new Error("expected a head point");
    }

    expect(screen.getByTestId("portfolio-value")).toHaveTextContent(
      formatFiat(head.valueMinor, "USD", "en", { scale: "minor" }),
    );
    expect(screen.getByTestId("portfolio-holdings")).toHaveTextContent(
      "1,200,000 sats",
    );
    expect(screen.getByTestId("portfolio-change")).toBeInTheDocument();
    expect(screen.getByTestId("portfolio-coverage")).toBeInTheDocument();
    expect(screen.getByTestId("portfolio-cost-basis")).toHaveTextContent(
      "$121.00",
    );
  });

  it("renders no currency message for a comparable log with no usable price", () => {
    renderCard([recorded()], { prices: makePriceSeries({ points: [] }) });

    expect(screen.getByTestId("portfolio-gain")).toHaveTextContent(
      "Unavailable",
    );
    expect(screen.queryByTestId("portfolio-currency")).not.toBeInTheDocument();
  });

  it("renders the realised figure of a disposal", () => {
    renderCard([
      recorded(JANUARY_10, 1_000_000, 20_000),
      disposal(FEBRUARY_20, 400_000, 30_000),
    ]);

    const figure = screen.getByTestId("portfolio-realised");

    expect(figure).toHaveTextContent("+$220.00");
    expect(figure.parentElement).toHaveTextContent("Realised P&L");
  });

  it("keeps the realised figure of a single-currency log in its own currency", () => {
    const { snapshot } = renderCard(
      [
        recorded(JANUARY_10, 1_000_000, 20_000, "EUR"),
        disposal(FEBRUARY_20, 400_000, 30_000, "EUR"),
      ],
      { prices: makePriceSeries({ currency: "EUR" }) },
    );

    expect(snapshot.currency).toBe("EUR");
    expect(screen.getByTestId("portfolio-realised")).toHaveTextContent(
      "+€220.00",
    );
  });

  it("sums the realised figure over proceeds rows of every recorded currency", () => {
    const { snapshot } = renderCard(
      [
        recorded(JANUARY_10, 200_000, 4_000),
        recorded(JANUARY_20, 500_000, 10_000, "EUR"),
        disposal(FEBRUARY_20, 100_000, 6_000),
        disposal(FEBRUARY_29, 100_000, 6_000),
        disposal(MARCH_5, 100_000, 4_000, "EUR"),
      ],
      {
        fx: AT_PAR_FX,
      },
    );

    expect(
      snapshot.realised.map((row) => ({
        currency: row.currency,
        gainMinor: row.gainMinor,
      })),
    ).toEqual([
      { currency: "USD", gainMinor: 4_000 },
      { currency: "USD", gainMinor: 4_000 },
      { currency: "USD", gainMinor: 2_000 },
    ]);
    expect(screen.getByTestId("portfolio-realised")).toHaveTextContent(
      "+$100.00",
    );
  });

  it("renders the no-disposal state on a comparable log", () => {
    renderCard([recorded()]);

    expect(screen.getByTestId("portfolio-realised-absent")).toHaveTextContent(
      "Not yet computed",
    );
    expect(screen.queryByTestId("portfolio-realised")).not.toBeInTheDocument();
  });

  it("renders the no-disposal state when the gain is withheld", () => {
    renderCard([recorded(JANUARY_10, 1_000_000, 20_000, "EUR")]);

    expect(screen.getByTestId("portfolio-realised-absent")).toHaveTextContent(
      "Not yet computed",
    );
  });

  it("renders the no-disposal state when the change is insufficient", () => {
    renderCard([recorded(FEBRUARY_29)], {
      range: "1D",
      prices: makePriceSeries({
        points: [makePricePoint(FEBRUARY_29, 61_500)],
      }),
    });

    expect(screen.getByTestId("portfolio-realised-absent")).toHaveTextContent(
      "Not yet computed",
    );
  });

  it("converts a disposal that draws lots in another currency", () => {
    const { snapshot } = renderCard(
      [
        recorded(JANUARY_10, 1_000_000, 20_000, "EUR"),
        disposal(FEBRUARY_20, 400_000, 30_000, "USD"),
      ],
      {
        fx: AT_PAR_FX,
      },
    );

    expect(snapshot.realised[0]?.currency).toBe("USD");
    expect(snapshot.realised[0]?.gainMinor).toBe(22_000);
    expect(screen.getByTestId("portfolio-realised")).toHaveTextContent(
      "+$220.00",
    );
    expect(
      screen.queryByTestId("portfolio-realised-absent"),
    ).not.toBeInTheDocument();
  });

  it("withholds the realised figure when a foreign disposal has no usable rate", () => {
    renderCard([
      recorded(JANUARY_10, 1_000_000, 20_000),
      disposal(FEBRUARY_20, 400_000, 30_000, "EUR"),
    ]);

    expect(screen.getByTestId("portfolio-realised-absent")).toHaveTextContent(
      "EUR and USD",
    );
    expect(screen.queryByTestId("portfolio-realised")).not.toBeInTheDocument();
    expect(
      screen.queryByTestId("portfolio-realised-cost"),
    ).not.toBeInTheDocument();
  });

  it("reads the realised captions from the message catalogue", () => {
    renderCard(
      [
        recorded(JANUARY_10, 1_000_000, 20_000, "EUR"),
        disposal(FEBRUARY_20, 400_000, 30_000, "EUR"),
      ],
      { catalogue: realisedCatalogue },
    );

    expect(screen.getByTestId("portfolio-realised-absent")).toHaveTextContent(
      "realised-held EUR",
    );
    expect(
      screen.getByTestId("portfolio-realised-absent").parentElement,
    ).toHaveTextContent("realised-title");
  });

  it("renders the cost basis of a log whose only realisation is an unpaired outflow", () => {
    const { snapshot } = renderCard([
      recorded(JANUARY_10, 1_000_000, 20_000),
      unpairedOutflow(FEBRUARY_20, 400_000),
    ]);

    expect(snapshot.currency).toBe("USD");
    expect(snapshot.realised).toHaveLength(1);
    expect(snapshot.realised[0]?.proceedsMinor).toBeNull();

    const figure = screen.getByTestId("portfolio-realised-cost");

    expect(figure).toHaveTextContent("$80.00");
    expect(figure).not.toHaveTextContent("+");
    expect(figure).not.toHaveTextContent("-");
    expect(figure.querySelector("svg")).toBeNull();
    expect(figure.parentElement?.parentElement).toHaveTextContent(
      "Realised P&L",
    );
    expect(
      screen.queryByTestId("portfolio-realised-absent"),
    ).not.toBeInTheDocument();
    expect(screen.queryByTestId("portfolio-realised")).not.toBeInTheDocument();
  });

  it("names the sats no lot explains beside the cost reading", () => {
    const { snapshot } = renderCard([
      recorded(JANUARY_10, 200_000, 4_000),
      unpairedOutflow(FEBRUARY_20, 400_000),
    ]);

    expect(snapshot.realised[0]?.unbackedSats).toBe(200_000);
    expect(screen.getByTestId("portfolio-realised-unbacked")).toHaveTextContent(
      formatSats(200_000, "en"),
    );
  });

  it("omits the unbacked line when the drawn basis explains every sat", () => {
    renderCard([
      recorded(JANUARY_10, 1_000_000, 20_000),
      unpairedOutflow(FEBRUARY_20, 400_000),
    ]);

    expect(
      screen.queryByTestId("portfolio-realised-unbacked"),
    ).not.toBeInTheDocument();
  });

  it("renders the converted cost reading when a no-proceeds row draws another currency", () => {
    const { snapshot } = renderCard(
      [
        recorded(JANUARY_1, 500_000, 10_000, "EUR"),
        recorded(JANUARY_10, 500_000, 10_000),
        unpairedOutflow(FEBRUARY_20, 600_000),
      ],
      {
        fx: AT_PAR_FX,
      },
    );

    expect(snapshot.currency).toBe("USD");
    expect(snapshot.realised[0]?.proceedsMinor).toBeNull();
    expect(snapshot.realised[0]?.currenciesPresent).toEqual(["EUR", "USD"]);
    expect(snapshot.realised[0]?.basisMinor).toBe(12_000);

    expect(screen.getByTestId("portfolio-realised-cost")).toHaveTextContent(
      "$120.00",
    );
    expect(
      screen.queryByTestId("portfolio-realised-absent"),
    ).not.toBeInTheDocument();
  });

  it("keeps the recorded-proceeds gain when a no-proceeds row sits beside it", () => {
    const { snapshot } = renderCard([
      recorded(JANUARY_1, 1_000_000, 20_000),
      recorded(JANUARY_10, 500_000, 10_000, "EUR"),
      disposal(FEBRUARY_20, 400_000, 30_000),
      unpairedOutflow(FEBRUARY_29, 700_000),
    ]);

    expect(snapshot.currency).toBe("USD");
    expect(snapshot.realised.map((row) => row.proceedsMinor !== null)).toEqual([
      true,
      false,
    ]);

    expect(screen.getByTestId("portfolio-realised")).toHaveTextContent(
      "+$220.00",
    );
    expect(
      screen.queryByTestId("portfolio-realised-absent"),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByTestId("portfolio-realised-cost"),
    ).not.toBeInTheDocument();
  });

  it("renders the no-disposal state when no no-proceeds row carries a basis currency", () => {
    renderCard([
      unknownBasis(BEFORE_PRICE_START, 1_000_000),
      unpairedOutflow(FEBRUARY_20, 400_000),
    ]);

    expect(screen.getByTestId("portfolio-realised-absent")).toHaveTextContent(
      "Not yet computed",
    );
    expect(
      screen.queryByTestId("portfolio-realised-cost"),
    ).not.toBeInTheDocument();
  });

  it("reads the cost captions from the message catalogue", () => {
    renderCard(
      [
        recorded(JANUARY_10, 200_000, 4_000),
        unpairedOutflow(FEBRUARY_20, 400_000),
      ],
      { catalogue: realisedCatalogue },
    );

    expect(screen.getByTestId("portfolio-realised-cost")).toHaveTextContent(
      "realised-cost $40.00",
    );
    expect(screen.getByTestId("portfolio-realised-unbacked")).toHaveTextContent(
      "realised-unbacked 200,000",
    );
    expect(
      screen.getByTestId("portfolio-realised-cost").parentElement
        ?.parentElement,
    ).toHaveTextContent("realised-title");
  });

  it("reads the no-disposal caption from the message catalogue", () => {
    renderCard([recorded()], { catalogue: realisedCatalogue });

    expect(screen.getByTestId("portfolio-realised-absent")).toHaveTextContent(
      "nothing-computed",
    );
  });

  it("shows how old the head price is beside the value it strikes", () => {
    renderCard([recorded()]);

    expect(screen.getByTestId("portfolio-value")).toHaveTextContent("$615.00");

    const freshness = screen.getByTestId("portfolio-freshness");

    expect(freshness).toHaveTextContent(HEAD_TIME);
    expect(freshness).toHaveTextContent("1 hour ago");
  });

  it("shows no freshness line and no value without a usable price point", () => {
    renderCard([recorded()], { prices: makePriceSeries({ points: [] }) });

    expect(screen.getByTestId("portfolio-value")).toHaveTextContent(
      "Unavailable",
    );
    expect(screen.queryByTestId("portfolio-freshness")).not.toBeInTheDocument();
  });

  it("keeps the freshness line when the head predates the ledger", () => {
    renderCard([recorded(MARCH_5)]);

    expect(screen.getByTestId("portfolio-value")).toHaveTextContent(
      "Unavailable",
    );
    expect(screen.getByTestId("portfolio-freshness")).toHaveTextContent(
      HEAD_TIME,
    );
  });

  it("anchors the range change on the head rather than the clock", () => {
    const now = FEBRUARY_29 + 400 * DAY_MS;

    vi.useFakeTimers({ now });

    try {
      renderCard([recorded()], { range: "1W", now });

      expect(screen.getByTestId("portfolio-change")).toHaveTextContent(
        "+$1.75",
      );
    } finally {
      vi.useRealTimers();
    }
  });

  it("splits the cost basis known and estimated summing to the total", () => {
    const { snapshot } = renderCard([
      recorded(),
      unknownBasis(JANUARY_10, 200_000),
    ]);

    expect(screen.getByTestId("portfolio-cost-basis")).toHaveTextContent(
      "$320.50",
    );
    expect(screen.getByTestId("portfolio-cost-basis-known")).toHaveTextContent(
      "$200.00",
    );
    expect(
      screen.getByTestId("portfolio-cost-basis-estimated"),
    ).toHaveTextContent("$120.50");
    expect(
      snapshot.coverage.knownBasisMinor + snapshot.coverage.estimatedBasisMinor,
    ).toBe(snapshot.costBasisMinor);
    expect(screen.getByTestId("portfolio-display-valuation")).toHaveTextContent(
      "not tax-grade",
    );
    expect(screen.queryByTestId("portfolio-coverage")).not.toBeInTheDocument();
    expect(
      screen.queryByTestId("portfolio-estimated-by-source"),
    ).not.toBeInTheDocument();
  });

  it("opens the estimated definition by hover, tap and by keyboard focus", () => {
    renderCard([recorded(), unknownBasis(JANUARY_10, 200_000)]);

    const info = screen.getByTestId("portfolio-cost-basis-estimated-info");
    const card = screen.getByTestId("portfolio-card");
    const tooltip = () =>
      document.querySelector("[data-slot='tooltip-content']");

    expect(tooltip()).toBeNull();
    expect(
      screen.queryByTestId("portfolio-cost-basis-estimated-definition"),
    ).not.toBeInTheDocument();
    fireEvent.pointerEnter(info);
    expect(tooltip()).toHaveTextContent(
      "price at receipt for lots with no recorded basis, or the recorded basis of the exchange lots a statement-lag correction assumes moved the receipt. It is derived at read and never written",
    );
    expect(card.contains(tooltip())).toBe(false);
    expect(
      screen.getByTestId("portfolio-cost-basis-estimated"),
    ).toHaveTextContent("$120.50");
    expect(screen.getByTestId("portfolio-display-valuation")).toBeVisible();
    fireEvent.pointerLeave(info);
    fireEvent.click(info);
    expect(tooltip()).toHaveTextContent(
      "price at receipt for lots with no recorded basis, or the recorded basis of the exchange lots a statement-lag correction assumes moved the receipt. It is derived at read and never written",
    );
    expect(card.contains(tooltip())).toBe(false);
    fireEvent.blur(info);
    fireEvent.focus(info);
    expect(tooltip()).toHaveAttribute("data-open");
    expect(tooltip()).toHaveTextContent(
      "price at receipt for lots with no recorded basis, or the recorded basis of the exchange lots a statement-lag correction assumes moved the receipt. It is derived at read and never written",
    );
    expect(
      screen.queryByTestId("portfolio-cost-basis-estimated-definition"),
    ).not.toBeInTheDocument();
  });

  it("opens the known definition by hover, tap and by keyboard focus", () => {
    renderCard([recorded(), unknownBasis(JANUARY_10, 200_000)]);

    const info = screen.getByTestId("portfolio-cost-basis-known-info");
    const card = screen.getByTestId("portfolio-card");
    const tooltip = () =>
      document.querySelector("[data-slot='tooltip-content']");

    expect(tooltip()).toBeNull();
    expect(
      screen.queryByTestId("portfolio-cost-basis-known-definition"),
    ).not.toBeInTheDocument();
    fireEvent.click(info);
    expect(tooltip()).toHaveTextContent(
      "recorded statement basis, a user-entered basis, or a basis carried across a pair",
    );
    expect(card.contains(tooltip())).toBe(false);
    expect(screen.getByTestId("portfolio-cost-basis-known")).toHaveTextContent(
      "$200.00",
    );
    expect(screen.getByTestId("portfolio-display-valuation")).toBeVisible();
    fireEvent.blur(info);
    fireEvent.pointerEnter(info);
    expect(tooltip()).toHaveTextContent(
      "recorded statement basis, a user-entered basis, or a basis carried across a pair",
    );
    fireEvent.pointerLeave(info);
    fireEvent.focus(info);
    expect(tooltip()).toHaveAttribute("data-open");
    expect(tooltip()).toHaveTextContent(
      "recorded statement basis, a user-entered basis, or a basis carried across a pair",
    );
    expect(
      screen.queryByTestId("portfolio-cost-basis-known-definition"),
    ).not.toBeInTheDocument();
  });

  it("splits the gain into BTC component and FX impact summing to the total", () => {
    const fx: FxSeries = {
      baseCurrency: "EUR",
      quoteCurrency: "USD",
      points: [
        { timestamp: JANUARY_10, rate: 1.1 },
        { timestamp: FEBRUARY_29, rate: 1.2 },
      ],
    };
    const { snapshot } = renderCard(
      [recorded(JANUARY_10, 1_000_000, 20_000, "EUR")],
      { fx },
    );

    expect(snapshot.gain?.btcComponentMinor).toBe(37_500);
    expect(snapshot.gain?.fxImpactMinor).toBe(2_000);
    expect(screen.getByTestId("portfolio-gain-btc")).toHaveTextContent(
      "+$375.00",
    );
    expect(screen.getByTestId("portfolio-gain-fx")).toHaveTextContent(
      "+$20.00",
    );
    expect(screen.getByTestId("portfolio-gain")).toHaveTextContent("+$395.00");
  });

  it("keeps the estimated basis by source in the snapshot without naming it on the card", () => {
    const cold: Source = {
      id: "src_cold",
      kind: "wallet",
      label: "Cold storage",
      status: "active",
      lastSyncedAt: null,
      lastError: null,
      createdAt: JANUARY_10,
      updatedAt: JANUARY_10,
    };
    const { snapshot } = renderCard(
      [
        {
          ...unknownBasis(JANUARY_10, 200_000),
          sourceId: "src_cold",
          sourceLabel: "Cold storage",
        },
      ],
      { sources: [cold] },
    );

    expect(snapshot.estimatedBySource).toEqual([
      {
        sourceId: "src_cold",
        label: "Cold storage",
        sats: 200_000,
        basisMinor: 12_050,
        statementPendingSats: 0,
      },
    ]);
    expect(
      screen.queryByTestId("portfolio-estimated-by-source"),
    ).not.toBeInTheDocument();
    expect(screen.queryByTestId("portfolio-coverage")).not.toBeInTheDocument();
  });

  it("keeps statement-pending lots in the snapshot without the pending caption on the card", () => {
    const exchange: Source = {
      id: "src_exchange",
      kind: "strike",
      label: "Strike",
      status: "active",
      lastSyncedAt: null,
      lastError: null,
      createdAt: JANUARY_1,
      updatedAt: JANUARY_1,
    };
    const wallet: Source = {
      ...exchange,
      id: "src_cold",
      kind: "wallet",
      label: "Cold storage",
    };
    const receipt = (id: string, occurredAt: number, sats: number) => ({
      ...unknownBasis(occurredAt, sats),
      id,
      sourceId: "src_cold",
      sourceLabel: "Cold storage",
    });
    const { snapshot } = renderCard(
      [
        {
          ...recorded(JANUARY_10, 1_000_000, 20_000),
          id: "evt_exchange_one",
          sourceId: "src_exchange",
          sourceLabel: "Strike",
        },
        {
          ...recorded(JANUARY_10, 500_000, 10_000),
          id: "evt_exchange_two",
          sourceId: "src_exchange",
          sourceLabel: "Strike",
        },
        receipt("evt_pending_one", FEBRUARY_20 + 3_600_000, 300_000),
        receipt("evt_pending_two", FEBRUARY_20 + 7_200_000, 400_000),
      ],
      {
        sources: [exchange, wallet],
        reconciliations: [
          {
            sourceId: "src_exchange",
            checkedAt: FEBRUARY_29,
            ledgerSats: 1_500_000,
            currentSats: 800_000,
            pendingSats: 0,
            reservedSats: 0,
            outgoingSats: 0,
            availableSats: 800_000,
            stacks: [],
            exchangeDeposits: [],
          },
        ],
        statements: [
          {
            sourceId: "src_exchange",
            fileName: "statement.csv",
            format: "strike",
            importedAt: FEBRUARY_20,
            period: { from: JANUARY_1, to: FEBRUARY_20 },
            unrecognisedRows: [],
          },
        ],
      },
    );

    expect(snapshot.estimatedBySource).toHaveLength(1);
    expect(snapshot.estimatedBySource[0]).toMatchObject({
      sourceId: "src_cold",
      sats: 700_000,
      statementPendingSats: 700_000,
    });
    expect(snapshot.estimatedBySource[0]?.statementPendingSats).toBe(700_000);
    expect(
      screen.queryByTestId("portfolio-estimated-by-source"),
    ).not.toBeInTheDocument();
    expect(screen.queryByText(/statement-pending/)).not.toBeInTheDocument();
  });

  it("strikes the total from counted holdings when the check is newer than the head price", () => {
    const exchange: Source = {
      id: "src_exchange",
      kind: "strike",
      label: "Strike",
      status: "active",
      lastSyncedAt: null,
      lastError: null,
      createdAt: JANUARY_1,
      updatedAt: JANUARY_1,
    };
    const wallet: Source = {
      ...exchange,
      id: "src_cold",
      kind: "wallet",
      label: "Cold storage",
    };
    const { snapshot } = renderCard(
      [
        {
          ...recorded(JANUARY_10, 1_000_000, 20_000),
          id: "evt_exchange_one",
          sourceId: "src_exchange",
          sourceLabel: "Strike",
        },
        {
          ...recorded(JANUARY_10, 500_000, 10_000),
          id: "evt_exchange_two",
          sourceId: "src_exchange",
          sourceLabel: "Strike",
        },
        {
          ...unknownBasis(FEBRUARY_20 + 3_600_000, 100_000),
          id: "evt_receipt",
          sourceId: "src_cold",
          sourceLabel: "Cold storage",
        },
      ],
      {
        prices: makePriceSeries({
          points: [
            makePricePoint(JANUARY_10, 60_000),
            makePricePoint(FEBRUARY_20, 60_000),
          ],
        }),
        sources: [exchange, wallet],
        reconciliations: [
          {
            sourceId: "src_exchange",
            checkedAt: FEBRUARY_29,
            ledgerSats: 1_500_000,
            currentSats: 800_000,
            pendingSats: 0,
            reservedSats: 0,
            outgoingSats: 0,
            availableSats: 800_000,
            stacks: [],
            exchangeDeposits: [],
          },
        ],
        statements: [
          {
            sourceId: "src_exchange",
            fileName: "statement.csv",
            format: "strike",
            importedAt: FEBRUARY_20,
            period: { from: JANUARY_1, to: FEBRUARY_20 },
            unrecognisedRows: [],
          },
        ],
      },
    );

    expect(snapshot.points.at(-1)).toEqual({
      timestamp: FEBRUARY_20,
      valueMinor: 48_000,
    });
    expect(snapshot.totalValueMinor).toBe(54_000);
    expect(screen.getByTestId("portfolio-value")).toHaveTextContent("$540.00");
    expect(screen.getByTestId("portfolio-holdings")).toHaveTextContent(
      "900,000 sats",
    );
  });

  it("lays the summary cards out from their container's width and wraps the value and percentage rows", () => {
    renderCard([recorded()]);

    const summary = screen.getByTestId("portfolio-summary");
    const grid = screen.getByTestId("portfolio-summary-grid");
    const gridClass = grid.getAttribute("class") ?? "";

    expect(summary).toHaveClass("@container/summary");
    expect(grid).toHaveClass("grid-cols-1");
    expect(gridClass).toMatch(/@min-\[[^\]]+\]\/summary:grid-cols-2/);
    expect(gridClass).toMatch(/@min-\[[^\]]+\]\/summary:grid-cols-3/);
    expect(gridClass).not.toMatch(/(?:^|\s)sm:/);
    expect(screen.getByTestId("portfolio-gain")).toHaveClass(
      "flex-wrap",
      "min-w-0",
    );
    expect(screen.getByTestId("portfolio-change")).toHaveClass(
      "flex-wrap",
      "min-w-0",
    );
  });

  it("reads every new caption from the message catalogue", () => {
    const catalogue = {
      ...messages,
      Portfolio: {
        ...messages.Portfolio,
        coverageUnknown: "unk {sats}",
        freshness: "fresh {time} {age}",
      },
    };

    renderCard(
      [
        recorded(JANUARY_10, 1_000_000, 20_000, "EUR"),
        unknownBasis(JANUARY_20, 200_000),
        unknownBasis(BEFORE_PRICE_START, 400_000),
      ],
      { catalogue },
    );

    expect(screen.getByTestId("portfolio-coverage")).toHaveTextContent(
      "unk 1,400,000",
    );
    expect(screen.getByTestId("portfolio-coverage").children).toHaveLength(1);
    expect(
      screen.queryByTestId("portfolio-estimated-by-source"),
    ).not.toBeInTheDocument();
    expect(screen.queryByTestId("portfolio-currency")).not.toBeInTheDocument();
    expect(screen.getByTestId("portfolio-freshness")).toHaveTextContent(
      "fresh",
    );
  });

  it("starts the cost-basis disclosure collapsed below md and reveals the existing figures on activation", () => {
    renderCard(
      [
        recorded(JANUARY_10, 1_000_000, 20_000),
        unknownBasis(JANUARY_20, 200_000),
        disposal(FEBRUARY_20, 400_000, 30_000),
      ],
      { mobile: true },
    );

    const toggle = screen.getByTestId("cost-basis-disclosure");
    const region = screen.getByTestId("cost-basis-disclosure-region");

    expect(toggle).toHaveAttribute("aria-expanded", "false");
    expect(toggle).toHaveAttribute("aria-controls", region.id);
    expect(toggle).toHaveTextContent("Cost basis & P&L");
    expect(region).not.toBeVisible();
    expect(screen.getByTestId("portfolio-value")).toBeVisible();
    expect(screen.getByTestId("portfolio-holdings")).toBeVisible();
    expect(screen.getByTestId("portfolio-change")).toBeVisible();
    expect(screen.getAllByTestId("portfolio-cost-basis")).toHaveLength(1);
    expect(
      within(region).getByTestId("portfolio-cost-basis-known"),
    ).toBeInTheDocument();
    expect(
      within(region).getByTestId("portfolio-cost-basis-estimated"),
    ).toBeInTheDocument();
    expect(
      within(region).getByTestId("portfolio-display-valuation"),
    ).toBeInTheDocument();
    expect(within(region).getByTestId("portfolio-gain")).toBeInTheDocument();
    expect(
      within(region).getByTestId("portfolio-gain-btc"),
    ).toBeInTheDocument();
    expect(within(region).getByTestId("portfolio-gain-fx")).toBeInTheDocument();
    expect(
      within(region).getByTestId("portfolio-realised"),
    ).toBeInTheDocument();

    fireEvent.click(toggle);

    expect(toggle).toHaveAttribute("aria-expanded", "true");
    expect(region).toBeVisible();
    expect(screen.getByTestId("portfolio-gain")).toBeVisible();
    expect(screen.getByTestId("portfolio-cost-basis-known-info")).toBeVisible();
  });

  it("keeps the figures in flow and renders no disclosure from md", () => {
    renderCard([recorded(), unknownBasis(JANUARY_10, 200_000)]);

    expect(
      screen.queryByTestId("cost-basis-disclosure"),
    ).not.toBeInTheDocument();
    expect(screen.getByTestId("portfolio-cost-basis")).toBeVisible();
    expect(screen.getByTestId("portfolio-gain")).toBeVisible();
    expect(screen.getByTestId("portfolio-display-valuation")).toBeVisible();
  });

  it("reads the cost-basis disclosure label from the message catalogue", () => {
    renderCard([recorded()], {
      mobile: true,
      catalogue: {
        ...messages,
        Portfolio: { ...messages.Portfolio, costBasisDisclosure: "fold" },
      },
    });

    expect(screen.getByTestId("cost-basis-disclosure")).toHaveTextContent(
      "fold",
    );
  });
});
