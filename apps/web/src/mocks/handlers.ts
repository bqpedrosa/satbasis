import type { HealthResponse } from "@zk-sats/api";
import { SUPPORTED_CURRENCIES } from "@zk-sats/core";
import { HttpResponse, http } from "msw";
import { type Currency, DEFAULT_CURRENCY } from "@/lib";
import { makePortfolioSnapshot, makePriceSeries } from "./fixtures";

export const MOCK_HEALTH: HealthResponse = {
  status: "ok",
  service: "zk-sats-api",
  timestamp: "2024-01-01T00:00:00.000Z",
  version: "0.1.0",
};

const PRICE_ERROR_SCENARIO = "priceError";
const PORTFOLIO_ERROR_SCENARIO = "portfolioError";
const EMPTY_SCENARIO = "empty";

const getScenarioParams = (): URLSearchParams => {
  if (typeof window === "undefined") {
    return new URLSearchParams();
  }

  return new URLSearchParams(window.location.search);
};

const isPriceErrorScenario = (): boolean =>
  getScenarioParams().get(PRICE_ERROR_SCENARIO) === "1";

const isPortfolioErrorScenario = (): boolean =>
  getScenarioParams().get(PORTFOLIO_ERROR_SCENARIO) === "1";

const isEmptyScenario = (): boolean =>
  getScenarioParams().get(EMPTY_SCENARIO) === "1";

const priceErrorResponse = () =>
  HttpResponse.json(
    {
      success: false,
      error: { code: "PRICE_PROVIDER_ERROR", message: "Price request failed" },
    },
    { status: 502 },
  );

const portfolioErrorResponse = () =>
  HttpResponse.json(
    {
      success: false,
      error: {
        code: "PORTFOLIO_UNAVAILABLE",
        message: "Portfolio request failed",
      },
    },
    { status: 502 },
  );

const getCurrency = (request: Request): Currency => {
  const value = new URL(request.url).searchParams.get("currency");

  return (
    SUPPORTED_CURRENCIES.find((currency) => currency === value) ??
    DEFAULT_CURRENCY
  );
};

export const handlers = [
  http.get("*/api/v1/health", () => {
    return HttpResponse.json({
      success: true,
      data: MOCK_HEALTH,
    });
  }),
  http.get("*/api/v1/price/series", ({ request }) => {
    if (isPriceErrorScenario()) {
      return priceErrorResponse();
    }

    return HttpResponse.json({
      success: true,
      data: makePriceSeries({ currency: getCurrency(request) }),
    });
  }),
  http.get("*/api/v1/portfolio", ({ request }) => {
    if (isPortfolioErrorScenario()) {
      return portfolioErrorResponse();
    }

    if (isEmptyScenario()) {
      return HttpResponse.json({
        success: true,
        data: makePortfolioSnapshot({
          currency: getCurrency(request),
          sats: 0,
          costBasisMinor: 0,
          points: [],
          breakdown: [],
          warnings: [],
        }),
      });
    }

    return HttpResponse.json({
      success: true,
      data: makePortfolioSnapshot({ currency: getCurrency(request) }),
    });
  }),
];
