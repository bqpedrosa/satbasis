import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { ChainStateUtxo, Source } from "@zk-sats/core";
import { NextIntlClientProvider } from "next-intl";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { QUERY_KEYS } from "@/lib";
import {
  clearSources,
  ledgerRepository,
  upsertEvents,
  upsertSources,
} from "@/lib/db";
import { db } from "@/lib/db/client";
import messages from "../../../../../messages/en.json";
import {
  flooredOutflowEvent,
  WALLET_SPEND_TXID,
} from "../../../../test/ledger-helpers";
import { ActivityScreen } from "./activity-screen";

const CHAIN_STATE_KEY = QUERY_KEYS.wallets.chainState(["wallet_floor"]);

const { queryEvents } = vi.hoisted(() => ({ queryEvents: vi.fn() }));
const { useOnlineStatus } = vi.hoisted(() => ({ useOnlineStatus: vi.fn() }));
const chainStateRead = vi.hoisted(() => ({
  failure: null as null | "error" | "pending",
  pending: new Promise<never>(() => undefined),
  rows: [] as ChainStateUtxo[],
}));
const sourcesRead = vi.hoisted(() => ({
  failure: null as null | "error" | "pending",
  pending: new Promise<never>(() => undefined),
}));
const storedWallet = vi.hoisted(
  (): Source => ({
    id: "wallet_floor",
    createdAt: 1,
    updatedAt: 1,
    kind: "wallet",
    label: "Ledger",
    status: "active",
    lastSyncedAt: null,
    lastError: null,
  }),
);

vi.mock("@/lib/db", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/db")>()),
  queryEvents,
  listUtxos: () => {
    if (chainStateRead.failure === "error") {
      return Promise.reject(new Error("CHAIN_STATE_UNAVAILABLE"));
    }

    if (chainStateRead.failure === "pending") {
      return chainStateRead.pending;
    }

    return Promise.resolve(chainStateRead.rows);
  },
}));
vi.mock("@/lib/sources-store", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/sources-store")>()),
  listSources: () => {
    if (sourcesRead.failure === "error") {
      return Promise.reject(new Error("SOURCE_READ_UNAVAILABLE"));
    }

    if (sourcesRead.failure === "pending") {
      return sourcesRead.pending;
    }

    return Promise.resolve([storedWallet]);
  },
}));
vi.mock("@/hooks/use-online-status", () => ({ useOnlineStatus }));
vi.mock("next/navigation", () => ({
  usePathname: () => "/activity",
  useRouter: () => ({ replace: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
}));

const pageOf = (data: unknown[]) => ({
  data,
  pagination: { nextCursor: null, prevCursor: null, hasNextPage: false },
});

const flooredChainState = (): ChainStateUtxo[] => [
  {
    id: "wallet_floor:spent",
    walletId: "wallet_floor",
    addressId: "wallet_floor:0:0",
    txid: "f0f0f0f0f0f0f0f0f0f0f0f0f0f0f0f0f0f0f0f0f0f0f0f0f0f0f0f0f0f0f0f0",
    vout: 0,
    valueSats: 100_000,
    blockHeight: 800_000,
    blockTime: 1_700_000_000_000,
    linkedEventId: null,
    spentByTxid: WALLET_SPEND_TXID,
    spentBlockHeight: 800_010,
    spentBlockTime: 1_700_000_060_000,
    spentFeeSats: 500,
  },
  {
    id: "wallet_floor:own",
    walletId: "wallet_floor",
    addressId: "wallet_floor:1:0",
    txid: WALLET_SPEND_TXID,
    vout: 0,
    valueSats: 104_500,
    blockHeight: 800_010,
    blockTime: 1_700_000_060_000,
    linkedEventId: null,
    spentByTxid: null,
    spentBlockHeight: null,
    spentBlockTime: null,
    spentFeeSats: null,
  },
];

const renderScreen = () => {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });

  render(
    <NextIntlClientProvider locale="en" messages={messages}>
      <QueryClientProvider client={queryClient}>
        <ActivityScreen />
      </QueryClientProvider>
    </NextIntlClientProvider>,
  );

  return queryClient;
};

const openTheOnlyRow = async () => {
  fireEvent.click(await screen.findByTestId("activity-row-open"));
};

const expectSheetWithoutResidue = () => {
  expect(screen.getByTestId("activity-table")).toBeInTheDocument();
  expect(
    screen.getByTestId("activity-detail-amount-missing"),
  ).toBeInTheDocument();
  expect(
    screen.queryByTestId("activity-detail-residue"),
  ).not.toBeInTheDocument();
};

beforeEach(() => {
  vi.clearAllMocks();
  useOnlineStatus.mockReturnValue(true);
  chainStateRead.failure = null;
  chainStateRead.rows = [];
  sourcesRead.failure = null;
});

describe("ActivityScreen states", () => {
  it("renders the table skeleton while the store read is pending", () => {
    queryEvents.mockReturnValue(new Promise(() => undefined));

    renderScreen();

    expect(screen.getByTestId("activity-loading")).toBeInTheDocument();
  });

  it("renders the error card when the store read fails", async () => {
    queryEvents.mockRejectedValue(new Error("store unavailable"));

    renderScreen();

    expect(await screen.findByTestId("activity-error")).toHaveTextContent(
      "Couldn't load your activity.",
    );
  });

  it("renders the offline message when the store read fails offline", async () => {
    useOnlineStatus.mockReturnValue(false);
    queryEvents.mockRejectedValue(new Error("store unavailable"));

    renderScreen();

    expect(await screen.findByTestId("activity-error")).toHaveTextContent(
      "You're offline",
    );
  });

  it("renders the empty state when the store has no matching events", async () => {
    queryEvents.mockResolvedValue(pageOf([]));

    renderScreen();

    expect(await screen.findByTestId("activity-empty")).toHaveTextContent(
      "No transactions match this filter.",
    );
  });
  it("shows the undoSourceGone copy when the entry's source is gone", async () => {
    const event = flooredOutflowEvent();

    await upsertSources([storedWallet]);
    await upsertEvents([event]);
    queryEvents.mockResolvedValue(pageOf([event]));

    renderScreen();
    await openTheOnlyRow();
    fireEvent.click(await screen.findByTestId("activity-delete-open"));
    fireEvent.click(await screen.findByTestId("activity-delete-confirm"));
    expect(await screen.findByTestId("activity-undo-bar")).toBeInTheDocument();

    await db.sources.delete(event.sourceId ?? "");
    fireEvent.click(screen.getByTestId("activity-undo"));

    expect(
      await screen.findByTestId("activity-undo-refused"),
    ).toHaveTextContent(messages.Activity.delete.undoSourceGone);

    await ledgerRepository.clear();
    await clearSources();
  });
});

describe("ActivityScreen while the chain-state read is unresolved", () => {
  it("renders the table and the sheet without a residue line while it is pending", async () => {
    chainStateRead.failure = "pending";
    queryEvents.mockResolvedValue(pageOf([flooredOutflowEvent()]));

    renderScreen();
    await openTheOnlyRow();

    expectSheetWithoutResidue();
  });

  it("renders the table and the sheet without a residue line while it fails", async () => {
    chainStateRead.failure = "error";
    queryEvents.mockResolvedValue(pageOf([flooredOutflowEvent()]));

    renderScreen();
    await openTheOnlyRow();

    expectSheetWithoutResidue();
  });
});

describe("ActivityScreen while the sources read is unresolved", () => {
  it("leaves a source the stored set cannot confirm unqualified while it is pending", async () => {
    sourcesRead.failure = "pending";
    queryEvents.mockResolvedValue(
      pageOf([flooredOutflowEvent({ sourceId: "src_gone" })]),
    );

    renderScreen();

    const row = await screen.findByTestId("activity-row");
    expect(row).toHaveTextContent("Cold wallet");
    expect(row).not.toHaveTextContent("removed source");
  });

  it("leaves a source the stored set cannot confirm unqualified when the read fails", async () => {
    sourcesRead.failure = "error";
    queryEvents.mockResolvedValue(
      pageOf([flooredOutflowEvent({ sourceId: "src_gone" })]),
    );

    renderScreen();

    const row = await screen.findByTestId("activity-row");
    expect(row).toHaveTextContent("Cold wallet");
    expect(row).not.toHaveTextContent("removed source");
  });

  it("marks that source once the read settles without it", async () => {
    queryEvents.mockResolvedValue(
      pageOf([flooredOutflowEvent({ sourceId: "src_gone" })]),
    );

    renderScreen();

    await waitFor(() => {
      expect(screen.getByTestId("activity-row")).toHaveTextContent(
        "Cold wallet (removed source)",
      );
    });
  });
});

describe("ActivityScreen over a stored chain state", () => {
  it("renders the residue for the floored outflow the chain state carries", async () => {
    chainStateRead.rows = flooredChainState();
    queryEvents.mockResolvedValue(pageOf([flooredOutflowEvent()]));

    renderScreen();
    await openTheOnlyRow();

    expect(
      await screen.findByTestId("activity-detail-residue"),
    ).toHaveTextContent(
      "This figure is the 100,000 sats of rows this wallet spent. The wallet's own outputs of the same transaction sum to 104,500, more than those rows, and the transaction's fee is 500 sats.",
    );
  });

  it("renders the sheet without a residue line when a restore left the chain state empty", async () => {
    queryEvents.mockResolvedValue(pageOf([flooredOutflowEvent()]));
    const queryClient = renderScreen();
    await openTheOnlyRow();

    await waitFor(() => {
      expect(queryClient.getQueryState(CHAIN_STATE_KEY)?.status).toBe(
        "success",
      );
    });
    expectSheetWithoutResidue();
  });
});
