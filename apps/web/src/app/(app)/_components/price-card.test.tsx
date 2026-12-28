import type { PricePoint, RangeValue } from "@satbasis/core";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor } from "@testing-library/react";
import { HttpResponse, http } from "msw/http";
import { NextIntlClientProvider } from "next-intl";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { formatDate } from "@/lib";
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
const FEBRUARY_29 = Date.UTC(2024, 1, 29);
const NOW = FEBRUARY_29 + 3 * DAY_MS;
const FRESHNESS_TIME_FORMAT: Intl.DateTimeFormatOptions = {
  dateStyle: "medium",
  timeStyle: "short",
};

const stubPriceSeries = (
  points: PricePoint[],
  spotTimestamp: number | null = points.at(-1)?.timestamp ?? null,
) =>
  server.use(
    http.get("*/api/v1/price/series", () =>
      HttpResponse.json({
        success: true,
        data: { currency: "USD", points, spotTimestamp },
      }),
    ),
  );

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(NOW);
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe("PriceCard", () => {
  it("renders the spot price and range change", async () => {
    renderCard("1M");

    await waitFor(() => {
      expect(screen.getByTestId("price-spot")).toHaveTextContent("$61,500.00");
    });

    expect(screen.getByTestId("price-change")).toBeInTheDocument();
  });

  it("C8 — renders the age of the spot figure it belongs to", async () => {
    renderCard("1M");

    await waitFor(() => {
      expect(screen.getByTestId("price-spot")).toHaveTextContent("$61,500.00");
    });

    expect(screen.getByTestId("price-freshness")).toHaveTextContent(
      formatDate(FEBRUARY_29, "en", FRESHNESS_TIME_FORMAT),
    );
    expect(screen.getByTestId("price-freshness")).toHaveTextContent(
      "3 days ago",
    );
  });

  it("shows the all-time change as a multiple", async () => {
    renderCard("ALL");

    await waitFor(() => {
      expect(screen.getByTestId("price-change")).toHaveTextContent("1.02×");
    });
  });

  it("C5/C7 — withholds the spot figure and its age when the stored head is not the spot", async () => {
    const points = [
      { timestamp: T0, price: 100 },
      { timestamp: T0 + 13 * DAY_MS, price: 200 },
    ];
    stubPriceSeries(points, null);

    renderCard("ALL");

    await waitFor(() => {
      expect(screen.getByTestId("price-spot")).toHaveTextContent("Unavailable");
    });

    expect(screen.queryByTestId("price-freshness")).not.toBeInTheDocument();
    expect(screen.getByTestId("price-change")).toHaveTextContent("2×");
  });

  it("C5 — withholds the spot figure when the marker names another point", async () => {
    stubPriceSeries(
      [
        { timestamp: T0, price: 100 },
        { timestamp: T0 + DAY_MS, price: 200 },
      ],
      T0,
    );

    renderCard("1M");

    await waitFor(() => {
      expect(screen.getByTestId("price-spot")).toHaveTextContent("Unavailable");
    });

    expect(screen.queryByTestId("price-freshness")).not.toBeInTheDocument();
  });

  it("C5 — withholds the spot figure when the stored row omits the marker", async () => {
    server.use(
      http.get("*/api/v1/price/series", () =>
        HttpResponse.json({
          success: true,
          data: {
            currency: "USD",
            points: [{ timestamp: T0, price: 100 }],
          },
        }),
      ),
    );

    renderCard("1M");

    await waitFor(() => {
      expect(screen.getByTestId("price-spot")).toHaveTextContent("Unavailable");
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
    stubPriceSeries(
      [
        { timestamp: T0, price: 100 },
        { timestamp: T0 + 5 * DAY_MS, price: 200 },
        { timestamp: T0 + 13 * DAY_MS, price: 0 },
      ],
      T0 + 5 * DAY_MS,
    );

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
