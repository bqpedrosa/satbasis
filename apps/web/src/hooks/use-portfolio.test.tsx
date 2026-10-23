import { renderHook, waitFor } from "@testing-library/react";
import { HttpResponse, http } from "msw";
import { beforeEach, describe, expect, it } from "vitest";
import { type Currency, QUERY_KEYS } from "@/lib";
import { ledgerRepository } from "@/lib/db";
import { makeLedgerEvent, makePortfolioSnapshot, server } from "@/mocks";
import { createQueryClient, createQueryWrapper } from "../test/query-wrapper";
import { usePortfolio } from "./use-portfolio";

const JANUARY_10 = Date.UTC(2024, 0, 10);
const FEBRUARY_20 = Date.UTC(2024, 1, 20);

const inWindowLog = () => [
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

const renderPortfolio = (currency: Currency = "USD") => {
  const queryClient = createQueryClient();
  const view = renderHook(() => usePortfolio(currency), {
    wrapper: createQueryWrapper(queryClient),
  });

  return { ...view, queryClient };
};

beforeEach(async () => {
  await ledgerRepository.clear();
});

describe("usePortfolio", () => {
  it("derives the snapshot from the stored log and the price series", async () => {
    await ledgerRepository.upsertEvents(inWindowLog());

    const { result } = renderPortfolio();

    await waitFor(() => {
      expect(result.current.data?.sats).toBe(1_500_000);
    });

    expect(result.current.data?.points.at(-1)?.valueMinor).toBe(92_250);
    expect(result.current.data?.gain?.gainMinor).toBe(57_250);
    expect(result.current.data?.breakdown).toEqual([]);
    expect(result.current.isEmpty).toBe(false);
  });

  it("makes no portfolio request", async () => {
    const requests: string[] = [];
    server.use(
      http.get("*/api/v1/portfolio", ({ request }) => {
        requests.push(request.url);
        return HttpResponse.json({
          success: true,
          data: makePortfolioSnapshot(),
        });
      }),
    );
    await ledgerRepository.upsertEvents(inWindowLog());

    const { result } = renderPortfolio();

    await waitFor(() => {
      expect(result.current.data).toBeDefined();
    });

    expect(requests).toEqual([]);
  });

  it("asks for one price series", async () => {
    let requests = 0;
    server.use(
      http.get("*/api/v1/price/series", () => {
        requests += 1;
        return HttpResponse.json({
          success: true,
          data: { currency: "USD", points: [] },
        });
      }),
    );

    const { result } = renderPortfolio();

    await waitFor(() => {
      expect(result.current.data).toBeDefined();
    });

    expect(requests).toBe(1);
  });

  it("reports an empty log as an explicit signal", async () => {
    await ledgerRepository.clear();

    const { result } = renderPortfolio();

    await waitFor(() => {
      expect(result.current.data).toBeDefined();
    });

    expect(result.current.isEmpty).toBe(true);
    expect(result.current.data?.points).toEqual([]);
    expect(result.current.data?.breakdown).toEqual([]);
  });

  it("reports a log with an event as not empty", async () => {
    await ledgerRepository.clear();
    await ledgerRepository.upsertEvents(inWindowLog());

    const { result } = renderPortfolio();

    await waitFor(() => {
      expect(result.current.data?.sats).toBe(1_500_000);
    });

    expect(result.current.isEmpty).toBe(false);
  });

  it("re-derives the snapshot when the ledger is invalidated", async () => {
    await ledgerRepository.upsertEvents([inWindowLog()[0]]);

    const { result, queryClient } = renderPortfolio();

    await waitFor(() => {
      expect(result.current.data?.sats).toBe(1_000_000);
    });

    await ledgerRepository.upsertEvents([inWindowLog()[1]]);
    await queryClient.invalidateQueries({ queryKey: QUERY_KEYS.ledger.all });

    await waitFor(() => {
      expect(result.current.data?.sats).toBe(1_500_000);
    });
    expect(queryClient.getQueryState(QUERY_KEYS.ledger.allEvents)?.status).toBe(
      "success",
    );
  });

  it("keeps the same snapshot object when a re-render changes nothing", async () => {
    await ledgerRepository.upsertEvents(inWindowLog());

    const { result, rerender } = renderPortfolio();

    await waitFor(() => {
      expect(result.current.data).toBeDefined();
    });

    const first = result.current.data;

    rerender();

    expect(result.current.data).toBe(first);
  });
});
