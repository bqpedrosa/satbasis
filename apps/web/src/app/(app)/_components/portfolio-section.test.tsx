import type { RangeValue } from "@satbasis/core";
import { makeDemoLedgerEvents } from "@satbasis/core/fixtures";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, render, screen, waitFor, within } from "@testing-library/react";
import { HttpResponse, http } from "msw/http";
import { NextIntlClientProvider } from "next-intl";
import { beforeEach, describe, expect, it } from "vitest";
import { QUERY_KEYS, resetPreferences, setLastBackupAt } from "@/lib";
import { clearSources, ledgerRepository } from "@/lib/db";
import {
  makeLedgerEvent,
  makePricePoint,
  makePriceSeries,
  server,
} from "@/mocks";
import messages from "../../../../messages/en.json";
import { PortfolioSection } from "./portfolio-section";

const DAY_MS = 86_400_000;
const JANUARY_10 = Date.UTC(2024, 0, 10);
const FEBRUARY_20 = Date.UTC(2024, 1, 20);
const FEBRUARY_29 = Date.UTC(2024, 1, 29);
const MARCH_5 = Date.UTC(2024, 2, 5);

beforeEach(async () => {
  resetPreferences();
  await ledgerRepository.clear();
});

const usdLog = () => [
  makeLedgerEvent({
    id: "evt_first",
    occurredAt: JANUARY_10,
    settlementCurrency: "USD",
    sats: 1_000_000,
    amountMinor: 20_000,
  }),
  makeLedgerEvent({
    id: "evt_second",
    occurredAt: FEBRUARY_20,
    settlementCurrency: "USD",
    sats: 500_000,
    amountMinor: 15_000,
  }),
];

const eurLog = () => [
  makeLedgerEvent({
    id: "evt_eur",
    occurredAt: JANUARY_10,
    settlementCurrency: "EUR",
    sats: 1_000_000,
    amountMinor: 20_000,
  }),
];

const servePrices = (points = makePriceSeries().points) =>
  server.use(
    http.get("*/api/v1/price/series", ({ request }) => {
      const currency =
        new URL(request.url).searchParams.get("currency") ?? "USD";

      return HttpResponse.json({
        success: true,
        data: { currency, points },
      });
    }),
  );

const failPrices = () =>
  server.use(
    http.get(
      "*/api/v1/price/series",
      () => new HttpResponse(null, { status: 502 }),
    ),
  );

const renderSection = (range: RangeValue = "ALL", mobile = false) => {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });

  const tree = (nextRange: RangeValue) => (
    <NextIntlClientProvider locale="en" messages={messages}>
      <QueryClientProvider client={queryClient}>
        <PortfolioSection currency="USD" range={nextRange} mobile={mobile} />
      </QueryClientProvider>
    </NextIntlClientProvider>
  );

  const { rerender } = render(tree(range));

  return {
    queryClient,
    rerender: (nextRange: RangeValue) => rerender(tree(nextRange)),
  };
};

const waitForLedgerCount = async (queryClient: QueryClient) => {
  await waitFor(() => {
    expect(
      queryClient.getQueryState(QUERY_KEYS.ledger.eventCount)?.status,
    ).toBe("success");
  });
};

describe("PortfolioSection", () => {
  it("renders the figures the engine derives from the stored log", async () => {
    await ledgerRepository.upsertEvents(usdLog());

    renderSection();

    await waitFor(() => {
      expect(screen.getByTestId("portfolio-value")).toHaveTextContent(
        "$922.50",
      );
    });

    expect(screen.getByTestId("portfolio-holdings")).toHaveTextContent(
      "0.01500000 BTC",
    );
    expect(screen.getByTestId("portfolio-holdings")).toHaveTextContent(
      "1,500,000 sats",
    );
    expect(screen.getByTestId("portfolio-cost-basis")).toHaveTextContent(
      "$350.00",
    );
    expect(screen.getByTestId("portfolio-gain")).toHaveTextContent("+$572.50");
    expect(screen.getByTestId("portfolio-gain")).toHaveTextContent("+163.57%");
    expect(screen.getByTestId("portfolio-change")).toHaveTextContent(
      "+$320.00",
    );
    expect(screen.getByTestId("portfolio-change")).toHaveTextContent("+53.11%");
  });

  it("renders the breakdown and the backup warning", async () => {
    await ledgerRepository.upsertEvents(makeDemoLedgerEvents());
    setLastBackupAt(Date.now() - 12 * DAY_MS);

    renderSection();

    await waitFor(() => {
      expect(screen.getByTestId("portfolio-breakdown")).toBeInTheDocument();
    });

    const breakdown = screen.getByTestId("portfolio-breakdown");
    const rows = within(breakdown).getAllByRole("listitem");

    expect(rows).toHaveLength(2);
    expect(rows[0]).toHaveTextContent("Cold storage");
    expect(rows[0]).toHaveTextContent("800,000 sats");
    expect(rows[0]).toHaveTextContent("$492.00");
    expect(rows[1]).toHaveTextContent("Strike");
    expect(rows[1]).toHaveTextContent("1,954,448 sats");
    expect(rows[1]).toHaveTextContent("$1,201.98");
    expect(
      await screen.findByRole("link", { name: /Last backup was 12 days ago/ }),
    ).toHaveAttribute("href", "/settings");
    expect(screen.getByTestId("portfolio-warnings")).toBeInTheDocument();
    expect(screen.getByTestId("portfolio-secondary-grid")).toHaveClass(
      "lg:grid-cols-2",
    );
  });

  it("warns at three days and names the exact age", async () => {
    await ledgerRepository.upsertEvents(makeDemoLedgerEvents());
    setLastBackupAt(Date.now() - 3 * DAY_MS);

    renderSection();

    expect(
      await screen.findByRole("link", { name: /Last backup was 3 days ago/ }),
    ).toHaveAttribute("href", "/settings");
  });

  it("does not warn about a two-day-old backup", async () => {
    await ledgerRepository.upsertEvents(makeDemoLedgerEvents());
    setLastBackupAt(Date.now() - 2 * DAY_MS);

    const { queryClient } = renderSection();

    await waitForLedgerCount(queryClient);

    expect(screen.queryByText(/Last backup was/)).not.toBeInTheDocument();
  });

  it("says no backup exists yet rather than counting zero days", async () => {
    await ledgerRepository.upsertEvents(makeDemoLedgerEvents());

    renderSection();

    const link = await screen.findByRole("link", {
      name: /No backup yet/,
    });

    expect(link).toHaveAttribute("href", "/settings");
    expect(screen.queryByText(/Last backup was 0 days ago/)).toBeNull();
  });

  it("omits every backup warning while the ledger is empty", async () => {
    setLastBackupAt(Date.now() - 30 * DAY_MS);

    const { queryClient } = renderSection();

    await waitForLedgerCount(queryClient);

    expect(screen.queryByText(/Last backup was/)).not.toBeInTheDocument();
    expect(screen.queryByText(/No backup yet/)).not.toBeInTheDocument();
  });

  it("drops the warning as soon as a backup is exported", async () => {
    await ledgerRepository.upsertEvents(makeDemoLedgerEvents());
    setLastBackupAt(Date.now() - 5 * DAY_MS);

    renderSection();

    await screen.findByRole("link", {
      name: /Last backup was 5 days ago/,
    });

    act(() => {
      setLastBackupAt(Date.now());
    });

    await waitFor(() => {
      expect(screen.queryByText(/Last backup was/)).not.toBeInTheDocument();
    });
  });

  it("shows the empty state for an empty log with no portfolio card", async () => {
    renderSection();

    await waitFor(() => {
      expect(screen.getByTestId("portfolio-empty")).toBeInTheDocument();
    });
    expect(screen.getByRole("link", { name: "Add a source" })).toHaveAttribute(
      "href",
      "/sources",
    );
    expect(screen.queryByTestId("portfolio-card")).not.toBeInTheDocument();
    expect(screen.queryByTestId("portfolio-breakdown")).not.toBeInTheDocument();
    expect(screen.queryByTestId("portfolio-warnings")).not.toBeInTheDocument();
  });

  it("renders the exchange-agnostic empty-state description", async () => {
    renderSection();

    const empty = await screen.findByTestId("portfolio-empty");
    const description = within(empty).getByText(
      "Add an exchange account or a watch-only wallet to build your portfolio.",
    );

    expect(description.textContent).toBe(
      "Add an exchange account or a watch-only wallet to build your portfolio.",
    );
    expect(empty).not.toHaveTextContent(/Strike|Coinbase/i);
  });

  it("shows the empty state even when the price request fails", async () => {
    failPrices();

    renderSection();

    await waitFor(() => {
      expect(screen.getByTestId("portfolio-empty")).toBeInTheDocument();
    });
    expect(screen.queryByTestId("portfolio-error")).not.toBeInTheDocument();
    expect(screen.queryByTestId("portfolio-card")).not.toBeInTheDocument();
  });

  it("renders an error state and offers a retry when the price request fails", async () => {
    await ledgerRepository.upsertEvents(usdLog());
    failPrices();

    renderSection();

    await waitFor(() => {
      expect(screen.getByTestId("portfolio-error")).toHaveTextContent(
        "Couldn't load your portfolio.",
      );
    });
    expect(screen.getByRole("button", { name: "Retry" })).toBeInTheDocument();
  });

  it("renders the card rather than the error when the series has no usable point", async () => {
    await ledgerRepository.upsertEvents(usdLog());
    servePrices([]);

    renderSection();

    await waitFor(() => {
      expect(screen.getByTestId("portfolio-value")).toHaveTextContent(
        "Unavailable",
      );
    });
    expect(screen.queryByTestId("portfolio-error")).not.toBeInTheDocument();
  });

  it("replaces the error with the card when a retry succeeds", async () => {
    await ledgerRepository.upsertEvents(usdLog());
    failPrices();

    renderSection();

    await waitFor(() => {
      expect(screen.getByTestId("portfolio-error")).toBeInTheDocument();
    });

    servePrices();
    screen.getByRole("button", { name: "Retry" }).click();

    await waitFor(() => {
      expect(screen.getByTestId("portfolio-value")).toHaveTextContent(
        "$922.50",
      );
    });
    expect(screen.queryByTestId("portfolio-error")).not.toBeInTheDocument();
  });

  it("renders the skeleton while the log is pending", async () => {
    renderSection();

    expect(screen.getByTestId("portfolio-loading")).toBeInTheDocument();
    expect(screen.queryByTestId("portfolio-value")).not.toBeInTheDocument();

    await screen.findByTestId("portfolio-empty");
  });

  it("withholds every figure when no price point is usable", async () => {
    await ledgerRepository.upsertEvents(usdLog());
    servePrices([]);

    renderSection();

    await waitFor(() => {
      expect(screen.getByTestId("portfolio-value")).toHaveTextContent(
        "Unavailable",
      );
    });

    expect(screen.getByTestId("portfolio-holdings")).toHaveTextContent(
      "Unavailable",
    );
    expect(screen.getByTestId("portfolio-cost-basis")).toHaveTextContent(
      "Unavailable",
    );
    expect(screen.getByTestId("portfolio-gain")).toHaveTextContent(
      "Unavailable",
    );
  });

  it("withholds only the total value when every event is after the price head", async () => {
    await ledgerRepository.upsertEvents([
      makeLedgerEvent({
        id: "evt_late",
        occurredAt: MARCH_5,
        settlementCurrency: "USD",
        sats: 1_000_000,
        amountMinor: 20_000,
      }),
    ]);
    servePrices();

    renderSection();

    await waitFor(() => {
      expect(screen.getByTestId("portfolio-value")).toHaveTextContent(
        "Unavailable",
      );
    });

    expect(screen.getByTestId("portfolio-holdings")).toHaveTextContent(
      "0.00000000 BTC",
    );
    expect(screen.getByTestId("portfolio-cost-basis")).toHaveTextContent(
      "$0.00",
    );
    expect(screen.getByTestId("portfolio-gain")).toHaveTextContent("$0.00");
  });

  it("renders a mixed-currency log converted in the preference currency", async () => {
    await ledgerRepository.upsertEvents([
      ...eurLog(),
      makeLedgerEvent({
        id: "evt_usd",
        occurredAt: FEBRUARY_20,
        settlementCurrency: "USD",
        sats: 500_000,
        amountMinor: 15_000,
      }),
    ]);
    servePrices();

    renderSection();

    await waitFor(() => {
      expect(screen.getByTestId("portfolio-value")).toHaveTextContent(
        "$922.50",
      );
    });

    expect(screen.getByTestId("portfolio-holdings")).toHaveTextContent(
      "0.01500000 BTC",
    );
    expect(screen.getByTestId("portfolio-cost-basis")).toHaveTextContent(
      "$370.00",
    );
    expect(screen.getByTestId("portfolio-gain")).toHaveTextContent("+$552.50");
    expect(screen.queryByTestId("portfolio-currency")).not.toBeInTheDocument();
    expect(
      screen.queryByTestId("portfolio-currency-caption"),
    ).not.toBeInTheDocument();
  });

  it("values a log recorded in another currency in the preference and shows no caption", async () => {
    await ledgerRepository.upsertEvents(eurLog());

    renderSection();

    await waitFor(() => {
      expect(screen.getByTestId("portfolio-value")).toHaveTextContent(
        "$615.00",
      );
    });

    expect(screen.getByTestId("portfolio-cost-basis")).toHaveTextContent(
      "$220.00",
    );
    expect(screen.getByTestId("portfolio-gain")).toHaveTextContent("+$395.00");
    expect(screen.getByTestId("portfolio-breakdown")).toHaveTextContent(
      "$615.00",
    );
    expect(
      screen.queryByTestId("portfolio-currency-caption"),
    ).not.toBeInTheDocument();
  });

  it("renders no currency caption when the log's currency is the preference", async () => {
    await ledgerRepository.upsertEvents(usdLog());

    renderSection();

    await waitFor(() => {
      expect(screen.getByTestId("portfolio-value")).toHaveTextContent(
        "$922.50",
      );
    });

    expect(
      screen.queryByTestId("portfolio-currency-caption"),
    ).not.toBeInTheDocument();
  });

  it("omits the warnings card when there are none", async () => {
    await ledgerRepository.upsertEvents(usdLog());
    await clearSources();
    setLastBackupAt(Date.now());

    renderSection();

    await waitFor(() => {
      expect(screen.getByTestId("portfolio-breakdown")).toBeInTheDocument();
    });
    expect(screen.queryByTestId("portfolio-warnings")).not.toBeInTheDocument();
    expect(screen.getByTestId("portfolio-secondary-grid")).not.toHaveClass(
      "lg:grid-cols-2",
    );
    expect(screen.getByTestId("portfolio-value")).toHaveTextContent("$922.50");
  });

  it("threads mobile below md into collapsed disclosures for the card, breakdown and warnings", async () => {
    await ledgerRepository.upsertEvents(usdLog());

    renderSection("ALL", true);

    await waitFor(() => {
      expect(screen.getByTestId("cost-basis-disclosure")).toBeInTheDocument();
    });

    expect(screen.getByTestId("cost-basis-disclosure")).toHaveAttribute(
      "aria-expanded",
      "false",
    );
    expect(
      screen.getByTestId("cost-basis-disclosure-region"),
    ).not.toBeVisible();
    expect(screen.getByTestId("breakdown-disclosure")).toHaveAttribute(
      "aria-expanded",
      "false",
    );
    expect(screen.getByTestId("warnings-disclosure")).toHaveAttribute(
      "aria-expanded",
      "false",
    );
  });

  it("keeps the same snapshot when only the range changes", async () => {
    await ledgerRepository.upsertEvents(usdLog());

    const { queryClient, rerender } = renderSection("ALL");

    await waitFor(() => {
      expect(screen.getByTestId("portfolio-value")).toHaveTextContent(
        "$922.50",
      );
    });

    const logState = queryClient.getQueryState(QUERY_KEYS.ledger.allEvents);

    rerender("1W");

    expect(screen.getByTestId("portfolio-value")).toHaveTextContent("$922.50");
    expect(
      queryClient.getQueryState(QUERY_KEYS.ledger.allEvents)?.dataUpdatedAt,
    ).toBe(logState?.dataUpdatedAt);
  });

  it("notes when the selected range has too little data", async () => {
    await ledgerRepository.upsertEvents([
      makeLedgerEvent({
        id: "evt_head",
        occurredAt: FEBRUARY_29,
        settlementCurrency: "USD",
        sats: 1_000_000,
        amountMinor: 20_000,
      }),
    ]);
    servePrices([makePricePoint(FEBRUARY_29, 61_500)]);

    renderSection("1D");

    await waitFor(() => {
      expect(screen.getByTestId("portfolio-change-empty")).toBeInTheDocument();
    });
    expect(screen.queryByTestId("portfolio-change")).not.toBeInTheDocument();
  });
});
