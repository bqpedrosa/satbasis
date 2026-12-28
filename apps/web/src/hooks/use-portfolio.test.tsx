import { makeDemoSource } from "@satbasis/core/fixtures";
import { act, renderHook, waitFor } from "@testing-library/react";
import { HttpResponse, http } from "msw/http";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { type Currency, QUERY_KEYS } from "@/lib";
import {
  clearReconciliations,
  clearSources,
  ledgerRepository,
  savePriceSeries,
  saveReconciliation,
  upsertSources,
} from "@/lib/db";
import { makeLedgerEvent, makePriceSeries, server } from "@/mocks";
import { createQueryClient, createQueryWrapper } from "../test/query-wrapper";
import { makeReconciliationRecord } from "../test/reconciliation-fixtures";
import { usePortfolio } from "./use-portfolio";

const JANUARY_10 = Date.UTC(2024, 0, 10);
const FEBRUARY_20 = Date.UTC(2024, 1, 20);

const sourcesRead = vi.hoisted(() => ({
  failure: null as null | "error" | "pending",
  pending: new Promise<never>(() => undefined),
}));

const chainStateRead = vi.hoisted(() => ({
  failure: null as null | "error" | "pending",
  pending: new Promise<never>(() => undefined),
}));

const tombstonesRead = vi.hoisted(() => ({
  failure: null as null | "error",
}));

const ledgerRead = vi.hoisted(() => ({
  failure: null as null | "pending",
  pending: new Promise<never>(() => undefined),
}));

vi.mock("@/lib/sources-store", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/sources-store")>();

  return {
    ...actual,
    listSources: () => {
      if (sourcesRead.failure === "error") {
        return Promise.reject(new Error("SOURCES_UNAVAILABLE"));
      }

      if (sourcesRead.failure === "pending") {
        return sourcesRead.pending;
      }

      return actual.listSources();
    },
  };
});

vi.mock("@/lib/db", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/db")>();

  return {
    ...actual,
    listUtxos: (walletId: string) => {
      if (chainStateRead.failure === "error") {
        return Promise.reject(new Error("CHAIN_STATE_UNAVAILABLE"));
      }

      if (chainStateRead.failure === "pending") {
        return chainStateRead.pending;
      }

      return actual.listUtxos(walletId);
    },
    listDeletedEvents: () =>
      tombstonesRead.failure === "error"
        ? Promise.reject(new Error("DELETED_EVENTS_UNAVAILABLE"))
        : actual.listDeletedEvents(),
    listEvents: () =>
      ledgerRead.failure === "pending"
        ? ledgerRead.pending
        : actual.listEvents(),
  };
});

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

const storedStrike = () =>
  makeDemoSource({ id: "src_1", kind: "strike", label: "Strike" });

const storedWallet = () =>
  makeDemoSource({ id: "src_wallet", kind: "wallet", label: "Cold wallet" });

const renderPortfolio = (currency: Currency = "USD") => {
  const queryClient = createQueryClient();
  const view = renderHook(() => usePortfolio(currency), {
    wrapper: createQueryWrapper(queryClient),
  });

  return { ...view, queryClient };
};

beforeEach(async () => {
  await ledgerRepository.clear();
  await clearSources();
  await clearReconciliations();
});

afterEach(() => {
  sourcesRead.failure = null;
  chainStateRead.failure = null;
  tombstonesRead.failure = null;
  ledgerRead.failure = null;
});

describe("usePortfolio", () => {
  it("requests the preference currency for a foreign-currency log and converts its basis", async () => {
    await ledgerRepository.upsertEvents([
      makeLedgerEvent({
        id: "evt_eur",
        occurredAt: JANUARY_10,
        settlementCurrency: "EUR",
        sats: 1_000_000,
        amountMinor: 20_000,
      }),
    ]);

    const { result, queryClient } = renderPortfolio("USD");

    await waitFor(() => {
      expect(
        queryClient.getQueryState(QUERY_KEYS.price.series("USD"))?.status,
      ).toBe("success");
    });

    await waitFor(() => {
      expect(result.current.data?.currency).toBe("USD");
      expect(result.current.data?.costBasisMinor).toBe(22_000);
    });
    expect(
      queryClient.getQueryState(QUERY_KEYS.price.series("EUR")),
    ).toBeUndefined();
    expect(result.current.data?.gain?.gainMinor).toBe(39_500);
  });

  it("asks for the preference's pair while the log is still pending", async () => {
    ledgerRead.failure = "pending";

    const { result, queryClient } = renderPortfolio("USD");

    await waitFor(() => {
      expect(
        queryClient.getQueryState(QUERY_KEYS.price.series("USD"))?.status,
      ).toBe("success");
    });

    expect(result.current.data).toBeUndefined();
    expect(
      queryClient.getQueryState(QUERY_KEYS.price.series("EUR")),
    ).toBeUndefined();
  });

  it("derives the snapshot from the stored log and the price series", async () => {
    await ledgerRepository.upsertEvents(inWindowLog());

    const { result } = renderPortfolio();

    await waitFor(() => {
      expect(result.current.data?.sats).toBe(1_500_000);
    });

    expect(result.current.data?.points.at(-1)?.valueMinor).toBe(92_250);
    expect(result.current.data?.gain?.gainMinor).toBe(57_250);
    expect(result.current.data?.breakdown).toEqual([
      {
        kind: "unknownSource",
        sourceId: "src_1",
        label: null,
        sats: 1_500_000,
        valueMinor: 92_250,
        currency: "USD",
        unknownBasisSats: 0,
        unknownBasisValueMinor: 0,
        unknownBasisOriginEventIds: [],
        uncountedSats: 0,
        observedSats: null,
        checkedAt: null,
      },
    ]);
    expect(result.current.isEmpty).toBe(false);
  });

  it("turns a stored source's lots into its own row", async () => {
    await ledgerRepository.upsertEvents(inWindowLog());
    await upsertSources([storedStrike()]);

    const { result } = renderPortfolio();

    await waitFor(() => {
      expect(result.current.data?.breakdown).toHaveLength(1);
    });

    expect(result.current.data?.breakdown).toEqual([
      {
        kind: "strike",
        sourceId: "src_1",
        label: "Strike",
        sats: 1_500_000,
        valueMinor: 92_250,
        currency: "USD",
        unknownBasisSats: 0,
        unknownBasisValueMinor: 0,
        unknownBasisOriginEventIds: [],
        uncountedSats: 0,
        observedSats: null,
        checkedAt: null,
      },
    ]);
  });

  it("carries a stored reconciliation's observed sats onto its source row", async () => {
    await ledgerRepository.upsertEvents(inWindowLog());
    await upsertSources([storedStrike()]);
    await saveReconciliation(
      makeReconciliationRecord({
        sourceId: "src_1",
        checkedAt: 123_456,
        ledgerSats: 1_500_000,
        currentSats: 1_400_000,
        availableSats: 1_400_000,
        stacks: [{ name: "Stack A", sats: 100_000 }],
      }),
    );

    const { result } = renderPortfolio();

    await waitFor(() => {
      expect(result.current.data?.breakdown[0]?.observedSats).toBe(1_500_000);
    });
    expect(result.current.data?.breakdown[0]?.checkedAt).toBe(123_456);
    expect(result.current.data?.sats).toBe(1_500_000);
  });

  it("makes no portfolio request", async () => {
    const requests: string[] = [];
    server.use(
      http.get("*/api/v1/portfolio", ({ request }) => {
        requests.push(request.url);
        return HttpResponse.json(
          {
            success: false,
            error: {
              code: "NOT_FOUND",
              message: "Route not found: /api/v1/portfolio",
            },
          },
          { status: 404 },
        );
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
          data: { currency: "USD", points: [], spotTimestamp: null },
        });
      }),
    );

    const { result } = renderPortfolio();

    await waitFor(() => {
      expect(result.current.data).toBeDefined();
    });

    expect(requests).toBe(1);
  });

  it("C9 — derives the snapshot at the stored head when the price route fails", async () => {
    await ledgerRepository.upsertEvents(inWindowLog());
    const series = makePriceSeries();
    const head = series.points.at(-1);
    await savePriceSeries({
      currency: "USD",
      points: series.points,
      fetchedAt: Date.now() - 120_000,
      spotTimestamp: series.spotTimestamp,
    });
    server.use(
      http.get("*/api/v1/price/series", () =>
        HttpResponse.json(
          {
            success: false,
            error: {
              code: "PRICE_PROVIDER_ERROR",
              message: "Price request failed",
            },
          },
          { status: 502 },
        ),
      ),
    );

    const { result } = renderPortfolio();

    await waitFor(() => {
      expect(result.current.data?.sats).toBe(1_500_000);
    });

    expect(result.current.data?.reference?.timestamp).toBe(head?.timestamp);
    expect(result.current.data?.reference?.ageMs).toBeGreaterThan(120_000);
    expect(result.current.data?.points.at(-1)?.timestamp).toBe(head?.timestamp);
    expect(result.current.isError).toBe(false);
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

  it("withholds the snapshot while the sources read is pending", async () => {
    sourcesRead.failure = "pending";
    await ledgerRepository.upsertEvents(inWindowLog());

    const { result } = renderPortfolio();

    await waitFor(() => {
      expect(result.current.isPending).toBe(true);
    });

    expect(result.current.data).toBeUndefined();
    expect(result.current.isError).toBe(false);
  });

  it("reports a failing sources read as an error", async () => {
    sourcesRead.failure = "error";
    await ledgerRepository.upsertEvents(inWindowLog());

    const { result } = renderPortfolio();

    await waitFor(() => {
      expect(result.current.isError).toBe(true);
    });

    expect(result.current.data).toBeUndefined();
  });

  it("re-reads the sources when the snapshot is refetched", async () => {
    await ledgerRepository.upsertEvents(inWindowLog());

    const { result } = renderPortfolio();

    await waitFor(() => {
      expect(result.current.data?.breakdown[0]?.kind).toBe("unknownSource");
    });

    await upsertSources([storedStrike()]);

    await act(async () => {
      await result.current.refetch();
    });

    await waitFor(() => {
      expect(result.current.data?.breakdown[0]?.kind).toBe("strike");
    });
  });

  it("re-reads the tombstones when the snapshot is refetched", async () => {
    await ledgerRepository.upsertEvents(inWindowLog());
    tombstonesRead.failure = "error";

    const { result } = renderPortfolio();

    await waitFor(() => {
      expect(result.current.isError).toBe(true);
    });

    tombstonesRead.failure = null;

    await act(async () => {
      await result.current.refetch();
    });

    await waitFor(() => {
      expect(result.current.data).toBeDefined();
    });

    expect(result.current.isError).toBe(false);
  });

  it("withholds the snapshot while the chain-state read is pending", async () => {
    await ledgerRepository.upsertEvents(inWindowLog());
    await upsertSources([storedWallet()]);
    chainStateRead.failure = "pending";

    const { result } = renderPortfolio();

    await waitFor(() => {
      expect(result.current.isPending).toBe(true);
    });

    expect(result.current.data).toBeUndefined();
    expect(result.current.isError).toBe(false);
  });

  it("reports a failing chain-state read as an error", async () => {
    await ledgerRepository.upsertEvents(inWindowLog());
    await upsertSources([storedWallet()]);
    chainStateRead.failure = "error";

    const { result } = renderPortfolio();

    await waitFor(() => {
      expect(result.current.isError).toBe(true);
    });

    expect(result.current.data).toBeUndefined();
  });

  it("re-reads the chain state when the snapshot is refetched", async () => {
    await ledgerRepository.upsertEvents(inWindowLog());
    await upsertSources([storedWallet()]);
    chainStateRead.failure = "error";

    const { result } = renderPortfolio();

    await waitFor(() => {
      expect(result.current.isError).toBe(true);
    });

    chainStateRead.failure = null;

    await act(async () => {
      await result.current.refetch();
    });

    await waitFor(() => {
      expect(result.current.data).toBeDefined();
    });

    expect(result.current.isError).toBe(false);
  });

  it("requests only the preference series for a mixed log and strikes every breakdown row in it", async () => {
    await ledgerRepository.upsertEvents([
      makeLedgerEvent({
        id: "evt_eur_leg",
        occurredAt: JANUARY_10,
        settlementCurrency: "EUR",
        sats: 1_000_000,
        amountMinor: 50_000,
        sourceId: "src_eur",
        sourceLabel: "Euro account",
      }),
      makeLedgerEvent({
        id: "evt_usd_leg",
        occurredAt: JANUARY_10,
        settlementCurrency: "USD",
        sats: 500_000,
        amountMinor: 30_000,
        sourceId: "src_usd",
        sourceLabel: "Dollar account",
      }),
    ]);
    await upsertSources([
      makeDemoSource({ id: "src_eur", kind: "strike", label: "Euro account" }),
      makeDemoSource({
        id: "src_usd",
        kind: "strike",
        label: "Dollar account",
      }),
    ]);

    const requested: string[] = [];
    server.use(
      http.get("*/api/v1/price/series", ({ request }) => {
        const currency = new URL(request.url).searchParams.get("currency");
        requested.push(currency ?? "");
        const series = makePriceSeries({ currency: "USD" });

        return HttpResponse.json({
          success: true,
          data: {
            currency: series.currency,
            points: series.points,
            spotTimestamp: series.spotTimestamp,
          },
        });
      }),
    );

    const { result } = renderPortfolio("USD");

    await waitFor(() => {
      expect(result.current.data?.breakdown).toHaveLength(2);
    });
    expect(result.current.data?.breakdown).toEqual([
      {
        kind: "strike",
        sourceId: "src_eur",
        label: "Euro account",
        currency: "USD",
        sats: 1_000_000,
        valueMinor: 61_500,
        unknownBasisSats: 0,
        unknownBasisValueMinor: 0,
        unknownBasisOriginEventIds: [],
        uncountedSats: 0,
        observedSats: null,
        checkedAt: null,
      },
      {
        kind: "strike",
        sourceId: "src_usd",
        label: "Dollar account",
        currency: "USD",
        sats: 500_000,
        valueMinor: 30_750,
        unknownBasisSats: 0,
        unknownBasisValueMinor: 0,
        unknownBasisOriginEventIds: [],
        uncountedSats: 0,
        observedSats: null,
        checkedAt: null,
      },
    ]);
    expect(requested.filter((currency) => currency === "EUR")).toHaveLength(0);
    expect(requested.filter((currency) => currency === "USD")).toHaveLength(1);
  });
});
