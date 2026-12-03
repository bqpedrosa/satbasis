import { render, screen } from "@testing-library/react";
import type { LedgerEvent, PriceSeries, RangeValue } from "@zk-sats/core";
import { NextIntlClientProvider } from "next-intl";
import { describe, expect, it, vi } from "vitest";
import {
  derivePortfolioSnapshot,
  formatDate,
  formatFiat,
  formatList,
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

type RenderOptions = {
  range?: RangeValue;
  prices?: PriceSeries;
  now?: number;
  catalogue?: typeof messages;
};

const renderCard = (
  events: readonly LedgerEvent[],
  {
    range = "ALL",
    prices = makePriceSeries(),
    now = NOW,
    catalogue = messages,
  }: RenderOptions = {},
) => {
  const snapshot = derivePortfolioSnapshot(
    {
      events,
      prices,
      groups: [],
      sources: [],
      chainState: [],
      unlinkedOutputs: [],
    },
    now,
  );

  const tree = (nextRange: RangeValue) => (
    <NextIntlClientProvider locale="en" messages={catalogue}>
      <PortfolioCard snapshot={snapshot} range={nextRange} />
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
  it("captions the estimated basis and the sats it covers", () => {
    const { snapshot } = renderCard([
      recorded(),
      unknownBasis(JANUARY_10, 200_000),
    ]);

    expect(snapshot.coverage.estimatedSats).toBe(200_000);
    expect(snapshot.coverage.estimatedBasisMinor).toBe(12_050);

    const caption = screen.getByTestId("portfolio-coverage");

    expect(caption).toHaveTextContent(
      formatFiat(snapshot.coverage.estimatedBasisMinor, "USD", "en", {
        scale: "minor",
      }),
    );
    expect(caption).toHaveTextContent(
      formatSats(snapshot.coverage.estimatedSats, "en"),
    );
    expect(caption).toHaveTextContent("$120.50");
    expect(caption).toHaveTextContent("200,000 sats");
    expect(caption).not.toHaveTextContent("%");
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

  it("keeps the coverage caption when the gain is withheld", () => {
    const { snapshot } = renderCard([
      recorded(JANUARY_10, 1_000_000, 20_000, "EUR"),
      unknownBasis(JANUARY_20, 200_000),
    ]);

    expect(snapshot.comparability.kind).toBe("notComparable");
    expect(snapshot.gain).toBeNull();
    expect(screen.getByTestId("portfolio-gain")).toHaveTextContent(
      "Unavailable",
    );
    expect(screen.getByTestId("portfolio-coverage")).toHaveTextContent(
      formatFiat(snapshot.coverage.estimatedBasisMinor, "USD", "en", {
        scale: "minor",
      }),
    );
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

  it("renders no gain figure when the currencies differ", () => {
    renderCard([recorded(JANUARY_10, 1_000_000, 20_000, "EUR")]);

    const gainBox = screen.getByTestId("portfolio-gain").parentElement;

    expect(gainBox).not.toHaveTextContent("$");
    expect(gainBox).not.toHaveTextContent("%");
    expect(gainBox?.querySelector("svg")).toBeNull();
    expect(screen.getByTestId("portfolio-gain")).toHaveTextContent(
      "Unavailable",
    );
  });

  it("names the single currency the ledger records", () => {
    renderCard([recorded(JANUARY_10, 1_000_000, 20_000, "EUR")]);

    expect(screen.getByTestId("portfolio-currency")).toHaveTextContent(
      formatList(["EUR"], "en"),
    );
  });

  it("names every recorded currency when a ledger mixes them", () => {
    const { snapshot } = renderCard([
      recorded(JANUARY_10, 1_000_000, 20_000, "EUR"),
      recorded(FEBRUARY_20, 500_000, 15_000, "USD"),
    ]);

    expect(snapshot.comparability).toEqual({
      kind: "notComparable",
      displayCurrency: "USD",
      currenciesPresent: ["EUR", "USD"],
    });
    expect(screen.getByTestId("portfolio-currency")).toHaveTextContent(
      formatList(["EUR", "USD"], "en"),
    );
    expect(screen.getByTestId("portfolio-currency")).toHaveTextContent(
      "EUR and USD",
    );
  });

  it("renders no currency message on a comparable log", () => {
    renderCard([recorded()]);

    expect(screen.queryByTestId("portfolio-currency")).not.toBeInTheDocument();
  });

  it("withholds only the cost basis and the gain when currencies differ", () => {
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
      "Unavailable",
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

  it("sums the recorded-proceeds rows of the card's currency", () => {
    const { snapshot } = renderCard([
      recorded(JANUARY_10, 200_000, 4_000),
      recorded(JANUARY_20, 500_000, 10_000, "EUR"),
      disposal(FEBRUARY_20, 100_000, 6_000),
      disposal(FEBRUARY_29, 100_000, 6_000),
      disposal(MARCH_5, 100_000, 4_000, "EUR"),
    ]);

    expect(
      snapshot.realised.map((row) => ({
        currency: row.currency,
        gainMinor: row.gainMinor,
      })),
    ).toEqual([
      { currency: "USD", gainMinor: 4_000 },
      { currency: "USD", gainMinor: 4_000 },
      { currency: "EUR", gainMinor: 2_000 },
    ]);
    expect(screen.getByTestId("portfolio-realised")).toHaveTextContent(
      "+$80.00",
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

  it("withholds the realised figure when the disposal draws another currency", () => {
    renderCard([
      recorded(JANUARY_10, 1_000_000, 20_000, "EUR"),
      disposal(FEBRUARY_20, 400_000, 30_000, "USD"),
    ]);

    expect(screen.getByTestId("portfolio-realised-absent")).toHaveTextContent(
      "EUR and USD",
    );
    expect(screen.queryByTestId("portfolio-realised")).not.toBeInTheDocument();
  });

  it("reads the realised captions from the message catalogue", () => {
    const catalogue = {
      ...messages,
      Portfolio: {
        ...messages.Portfolio,
        realisedTitle: "realised-title",
        realisedWithheld: "realised-held {currencies}",
      },
    };

    renderCard(
      [
        recorded(JANUARY_10, 1_000_000, 20_000, "EUR"),
        disposal(FEBRUARY_20, 400_000, 30_000),
      ],
      { catalogue },
    );

    expect(screen.getByTestId("portfolio-realised-absent")).toHaveTextContent(
      "realised-held EUR and USD",
    );
    expect(
      screen.getByTestId("portfolio-realised-absent").parentElement,
    ).toHaveTextContent("realised-title");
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

  it("reads every new caption from the message catalogue", () => {
    const catalogue = {
      ...messages,
      Portfolio: {
        ...messages.Portfolio,
        coverageEstimated: "est {basis} {sats}",
        coverageUnknown: "unk {sats}",
        notComparable: "nc {currencies}",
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

    expect(screen.getByTestId("portfolio-coverage")).toHaveTextContent("est");
    expect(screen.getByTestId("portfolio-coverage")).toHaveTextContent(
      "unk 400,000",
    );
    expect(screen.getByTestId("portfolio-currency")).toHaveTextContent(
      "nc EUR and USD",
    );
    expect(screen.getByTestId("portfolio-freshness")).toHaveTextContent(
      "fresh",
    );
  });
});
