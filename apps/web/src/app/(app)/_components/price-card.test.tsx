import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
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
  const onRangeChange = vi.fn();

  render(
    <NextIntlClientProvider locale="en" messages={messages}>
      <QueryClientProvider client={queryClient}>
        <PriceCard currency="USD" range={range} onRangeChange={onRangeChange} />
      </QueryClientProvider>
    </NextIntlClientProvider>,
  );

  return { onRangeChange };
};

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

  it("forwards a range selection change", async () => {
    const { onRangeChange } = renderCard("1M");

    await waitFor(() => {
      expect(screen.getByTestId("price-spot")).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole("button", { name: "1Y" }));

    expect(onRangeChange).toHaveBeenCalledWith("1Y");
  });
});
