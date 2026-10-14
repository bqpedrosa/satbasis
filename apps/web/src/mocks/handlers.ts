import type { HealthResponse } from "@zk-sats/api";
import {
  LEDGER_EVENT_TYPES,
  LEDGER_ORDERS,
  type LedgerEventType,
  type LedgerOrder,
  RECEIPT_CLASSIFICATIONS,
  type ReceiptClassification,
  SUPPORTED_CURRENCIES,
} from "@zk-sats/core";
import { HttpResponse, http } from "msw";
import { type Currency, DEFAULT_CURRENCY } from "@/lib";
import { makePortfolioSnapshot, makePriceSeries } from "./fixtures";
import {
  classifyStoredLedgerEvent,
  listStoredLedgerEvents,
  pairStoredLedgerEvents,
  unpairStoredLedgerEvents,
} from "./ledger-store";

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

const validationErrorResponse = (message: string) =>
  HttpResponse.json(
    { success: false, error: { code: "VALIDATION_ERROR", message } },
    { status: 400 },
  );

const ledgerNotFoundResponse = (id: string) =>
  HttpResponse.json(
    {
      success: false,
      error: {
        code: "LEDGER_EVENT_NOT_FOUND",
        message: `Ledger event not found: ${id}`,
      },
    },
    { status: 404 },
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
  http.get("*/api/v1/ledger/events", async ({ request }) => {
    const searchParams = new URL(request.url).searchParams;
    const typeParam = searchParams.get("type");
    const limitParam = searchParams.get("limit");
    const orderParam = searchParams.get("order");
    const limit = limitParam === null ? undefined : Number(limitParam);

    if (
      typeParam !== null &&
      !LEDGER_EVENT_TYPES.includes(typeParam as LedgerEventType)
    ) {
      return validationErrorResponse("Invalid ledger query");
    }

    if (
      orderParam !== null &&
      !LEDGER_ORDERS.includes(orderParam as LedgerOrder)
    ) {
      return validationErrorResponse("Invalid ledger query");
    }

    if (
      limit !== undefined &&
      (!Number.isInteger(limit) || limit < 1 || limit > 100)
    ) {
      return validationErrorResponse("Invalid ledger query");
    }

    const page = await listStoredLedgerEvents({
      cursor: searchParams.get("cursor"),
      limit,
      direction:
        searchParams.get("direction") === "backward" ? "backward" : "forward",
      order: (orderParam ?? "desc") as LedgerOrder,
      type: (typeParam ?? undefined) as LedgerEventType | undefined,
    });

    return HttpResponse.json({ success: true, data: page });
  }),
  http.post("*/api/v1/ledger/events/:id/pair", async ({ request, params }) => {
    const { id } = params as { id: string };
    const body = (await request.json()) as { counterpartId?: unknown };

    if (
      typeof body.counterpartId !== "string" ||
      body.counterpartId.length === 0
    ) {
      return validationErrorResponse("Invalid pairing payload");
    }

    const events = await pairStoredLedgerEvents(id, body.counterpartId);

    return events === null
      ? ledgerNotFoundResponse(id)
      : HttpResponse.json({ success: true, data: events });
  }),
  http.delete("*/api/v1/ledger/events/:id/pair", async ({ params }) => {
    const { id } = params as { id: string };
    const events = await unpairStoredLedgerEvents(id);

    return events === null
      ? ledgerNotFoundResponse(id)
      : HttpResponse.json({ success: true, data: events });
  }),
  http.patch(
    "*/api/v1/ledger/events/:id/classification",
    async ({ request, params }) => {
      const { id } = params as { id: string };
      const body = (await request.json()) as {
        classification?: unknown;
        basisMinor?: unknown;
      };

      if (
        typeof body.classification !== "string" ||
        !RECEIPT_CLASSIFICATIONS.includes(
          body.classification as ReceiptClassification,
        ) ||
        typeof body.basisMinor !== "number" ||
        !Number.isInteger(body.basisMinor) ||
        body.basisMinor < 0
      ) {
        return validationErrorResponse("Invalid classification payload");
      }

      const event = await classifyStoredLedgerEvent(
        id,
        body.classification as ReceiptClassification,
        body.basisMinor,
      );

      return event === null
        ? ledgerNotFoundResponse(id)
        : HttpResponse.json({ success: true, data: event });
    },
  ),
];
