import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor } from "@testing-library/react";
import type { RangeValue } from "@zk-sats/core";
import { HttpResponse, http } from "msw";
import { NextIntlClientProvider } from "next-intl";
import { describe, expect, it } from "vitest";
import {
  makePortfolioSnapshot,
  makePortfolioValuePoint,
  server,
} from "@/mocks";
import messages from "../../../../messages/en.json";
import { PortfolioSection } from "./portfolio-section";

const renderSection = (range: RangeValue = "ALL") => {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });

  render(
    <NextIntlClientProvider locale="en" messages={messages}>
      <QueryClientProvider client={queryClient}>
        <PortfolioSection currency="USD" range={range} />
      </QueryClientProvider>
    </NextIntlClientProvider>,
  );
};

describe("PortfolioSection", () => {
  it("renders the value, cost basis and the two profit figures", async () => {
    renderSection();

    await waitFor(() => {
      expect(screen.getByTestId("portfolio-value")).toHaveTextContent(
        "$2,340.25",
      );
    });

    expect(screen.getByTestId("portfolio-holdings")).toHaveTextContent(
      "0.03720000 BTC",
    );
    expect(screen.getByTestId("portfolio-cost-basis")).toHaveTextContent(
      "$1,720.00",
    );
    expect(screen.getByTestId("portfolio-gain")).toBeInTheDocument();
    expect(screen.getByTestId("portfolio-change")).toBeInTheDocument();
    expect(screen.getAllByText("Not yet computed")).toHaveLength(2);
  });

  it("renders the breakdown and links every warning to its screen", async () => {
    renderSection();

    await waitFor(() => {
      expect(screen.getByTestId("portfolio-breakdown")).toBeInTheDocument();
    });

    expect(screen.getByText("Unknown basis")).toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: /lot has no known cost basis/ }),
    ).toHaveAttribute("href", "/activity");
    expect(
      screen.getByRole("link", { name: /Last backup was 12 days ago/ }),
    ).toHaveAttribute("href", "/settings");
    expect(
      screen.getByRole("link", { name: /could not be synced/ }),
    ).toHaveAttribute("href", "/sources");
  });

  it("shows the empty state with the add-source action and no portfolio card", async () => {
    server.use(
      http.get("*/api/v1/portfolio", () =>
        HttpResponse.json({
          success: true,
          data: makePortfolioSnapshot({
            sats: 0,
            costBasisMinor: 0,
            points: [],
            breakdown: [],
            warnings: [],
          }),
        }),
      ),
    );

    renderSection();

    await waitFor(() => {
      expect(screen.getByTestId("portfolio-empty")).toBeInTheDocument();
    });
    expect(screen.getByRole("link", { name: "Add a source" })).toHaveAttribute(
      "href",
      "/sources",
    );
    expect(screen.queryByTestId("portfolio-card")).not.toBeInTheDocument();
  });

  it("omits the warnings card when there are none", async () => {
    server.use(
      http.get("*/api/v1/portfolio", () =>
        HttpResponse.json({
          success: true,
          data: makePortfolioSnapshot({ warnings: [] }),
        }),
      ),
    );

    renderSection();

    await waitFor(() => {
      expect(screen.getByTestId("portfolio-card")).toBeInTheDocument();
    });
    expect(screen.queryByTestId("portfolio-warnings")).not.toBeInTheDocument();
  });

  it("notes when the selected range has too little data", async () => {
    server.use(
      http.get("*/api/v1/portfolio", () =>
        HttpResponse.json({
          success: true,
          data: makePortfolioSnapshot({
            points: [makePortfolioValuePoint(1_700_000_000_000, 100_000)],
          }),
        }),
      ),
    );

    renderSection("1D");

    await waitFor(() => {
      expect(screen.getByTestId("portfolio-change-empty")).toBeInTheDocument();
    });
    expect(screen.queryByTestId("portfolio-change")).not.toBeInTheDocument();
  });

  it("renders an error state and offers a retry", async () => {
    server.use(
      http.get(
        "*/api/v1/portfolio",
        () => new HttpResponse(null, { status: 500 }),
      ),
    );

    renderSection();

    await waitFor(() => {
      expect(screen.getByTestId("portfolio-error")).toHaveTextContent(
        "Couldn't load your portfolio.",
      );
    });
    expect(screen.getByRole("button", { name: "Retry" })).toBeInTheDocument();
  });
});
