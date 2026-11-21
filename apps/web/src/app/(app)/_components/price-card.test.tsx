import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor } from "@testing-library/react";
import type { PricePoint, RangeValue } from "@zk-sats/core";
import { HttpResponse, http } from "msw";
import { NextIntlClientProvider } from "next-intl";
import { afterEach, describe, expect, it, vi } from "vitest";
import { server } from "@/mocks";
import messages from "../../../../messages/en.json";
import { PriceCard } from "./price-card";

const renderCard = (range: RangeValue = "1M") => {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });

  render(
    <NextIntlClientProvider locale="en" messages={messages}>
      <QueryClientProvider client={queryClient}>
        <PriceCard currency="USD" range={range} />
      </QueryClientProvider>
    </NextIntlClientProvider>,
  );
};

const T0 = Date.UTC(2024, 0, 1);
const DAY_MS = 86_400_000;

const stubPriceSeries = (points: PricePoint[]) =>
  server.use(
    http.get("*/api/v1/price/series", () =>
      HttpResponse.json({ success: true, data: { currency: "USD", points } }),
    ),
  );

describe("PriceCard", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("renders the spot price and range change", async () => {
    renderCard("1M");

    await waitFor(() => {
      expect(screen.getByTestId("price-spot")).toHaveTextContent("$61,500.00");
    });

    expect(screen.getByTestId("price-change")).toBeInTheDocument();
  });

  it("shows the all-time change as a multiple", async () => {
    renderCard("ALL");

    await waitFor(() => {
      expect(screen.getByTestId("price-change")).toHaveTextContent("1.02×");
    });
  });

  it("notes when a range has too little data", async () => {
    stubPriceSeries([{ timestamp: 1, price: 100 }]);

    renderCard("ALL");

    await waitFor(() => {
      expect(screen.getByTestId("price-change-empty")).toBeInTheDocument();
    });
  });

  it("reads the spot and the change at the last usable point when the newest point is unusable", async () => {
    stubPriceSeries([
      { timestamp: T0, price: 100 },
      { timestamp: T0 + 5 * DAY_MS, price: 200 },
      { timestamp: T0 + 13 * DAY_MS, price: 0 },
    ]);

    renderCard("1W");

    await waitFor(() => {
      expect(screen.getByTestId("price-spot")).toHaveTextContent("$200.00");
    });

    expect(screen.getByTestId("price-change")).toHaveTextContent("+100.00%");
  });

  it("shows the unavailable spot and the insufficient-data label when no point is usable", async () => {
    stubPriceSeries([
      { timestamp: T0, price: 0 },
      { timestamp: T0 + DAY_MS, price: -5 },
    ]);

    renderCard("1M");

    await waitFor(() => {
      expect(screen.getByTestId("price-spot")).toHaveTextContent("Unavailable");
    });

    expect(screen.getByTestId("price-change-empty")).toBeInTheDocument();
    expect(screen.queryByTestId("price-change")).not.toBeInTheDocument();
  });

  it("shows the unavailable spot and no change when the series is empty", async () => {
    stubPriceSeries([]);

    renderCard("ALL");

    await waitFor(() => {
      expect(screen.getByTestId("price-spot")).toHaveTextContent("Unavailable");
    });

    expect(screen.getByTestId("price-change-empty")).toBeInTheDocument();
  });

  it("shows the price and the insufficient-data label when one point is usable", async () => {
    stubPriceSeries([{ timestamp: T0, price: 100 }]);

    renderCard("1M");

    await waitFor(() => {
      expect(screen.getByTestId("price-spot")).toHaveTextContent("$100.00");
    });

    expect(screen.getByTestId("price-change-empty")).toBeInTheDocument();
  });

  it("renders an error state and offers a retry", async () => {
    server.use(
      http.get(
        "*/api/v1/price/series",
        () => new HttpResponse(null, { status: 500 }),
      ),
    );

    renderCard("1M");

    await waitFor(() => {
      expect(screen.getByTestId("price-error")).toHaveTextContent(
        "Couldn't load the Bitcoin price.",
      );
    });
    expect(screen.getByRole("button", { name: "Retry" })).toBeInTheDocument();
  });

  it("distinguishes the offline state from a generic error", async () => {
    vi.spyOn(window.navigator, "onLine", "get").mockReturnValue(false);
    server.use(
      http.get(
        "*/api/v1/price/series",
        () => new HttpResponse(null, { status: 500 }),
      ),
    );

    renderCard("1M");

    await waitFor(() => {
      expect(screen.getByTestId("price-error")).toHaveTextContent(
        "You're offline.",
      );
    });
  });
});
