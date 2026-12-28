import type { ChainStateUtxo, Source } from "@satbasis/core";
import { makeDemoSources } from "@satbasis/core/fixtures";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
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
import { makeDemoLedgerEvents } from "@/mocks";
import messages from "../../../../../messages/en.json";
import {
  flooredOutflowEvent,
  pairedDemoTransfer,
  pendingInflowEvent,
  receiptWithoutAmount,
  WALLET_SPEND_TXID,
} from "../../../../test/ledger-helpers";
import { ActivityScreen } from "./activity-screen";

const CHAIN_STATE_KEY = QUERY_KEYS.wallets.chainState(["wallet_floor"]);

const { queryEventPage } = vi.hoisted(() => ({ queryEventPage: vi.fn() }));
const navigation = vi.hoisted(() => ({
  search: "",
  replace: vi.fn<(url: string, options: { scroll: boolean }) => void>(),
}));
const { useOnlineStatus } = vi.hoisted(() => ({ useOnlineStatus: vi.fn() }));
const chainStateRead = vi.hoisted(() => ({
  failure: null as null | "error" | "pending",
  pending: new Promise<never>(() => undefined),
  rows: [] as ChainStateUtxo[],
}));
const sourcesRead = vi.hoisted(() => ({
  failure: null as null | "error" | "pending",
  pending: new Promise<never>(() => undefined),
  rows: null as Source[] | null,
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
  queryEventPage,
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

    return Promise.resolve(sourcesRead.rows ?? [storedWallet]);
  },
}));
vi.mock("@/hooks/use-online-status", () => ({ useOnlineStatus }));
vi.mock("next/navigation", () => ({
  usePathname: () => "/activity",
  useRouter: () => ({ replace: navigation.replace }),
  useSearchParams: () => new URLSearchParams(navigation.search),
}));

const pageOf = (data: unknown[], total: number = data.length) => ({
  data,
  total,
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
  navigation.search = "";
  navigation.replace.mockImplementation((url) => {
    navigation.search = url.split("?")[1] ?? "";
  });
  useOnlineStatus.mockReturnValue(true);
  chainStateRead.failure = null;
  chainStateRead.rows = [];
  sourcesRead.failure = null;
  sourcesRead.rows = null;
});

describe("ActivityScreen states", () => {
  it("renders the table skeleton while the store read is pending", () => {
    queryEventPage.mockReturnValue(new Promise(() => undefined));

    renderScreen();

    expect(screen.getByTestId("activity-loading")).toBeInTheDocument();
  });

  it("renders the error card when the store read fails", async () => {
    queryEventPage.mockRejectedValue(new Error("store unavailable"));

    renderScreen();

    expect(await screen.findByTestId("activity-error")).toHaveTextContent(
      "Couldn't load your activity.",
    );
  });

  it("renders the offline message when the store read fails offline", async () => {
    useOnlineStatus.mockReturnValue(false);
    queryEventPage.mockRejectedValue(new Error("store unavailable"));

    renderScreen();

    expect(await screen.findByTestId("activity-error")).toHaveTextContent(
      "You're offline",
    );
  });

  it("renders the empty state when the store has no matching events", async () => {
    queryEventPage.mockResolvedValue(pageOf([]));

    renderScreen();

    expect(await screen.findByTestId("activity-empty")).toHaveTextContent(
      "No transactions match this filter.",
    );
  });
  it("shows the undoSourceGone copy when the entry's source is gone", async () => {
    const event = flooredOutflowEvent();

    await upsertSources([storedWallet]);
    await upsertEvents([event]);
    queryEventPage.mockResolvedValue(pageOf([event]));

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
    queryEventPage.mockResolvedValue(pageOf([flooredOutflowEvent()]));

    renderScreen();
    await openTheOnlyRow();

    expectSheetWithoutResidue();
  });

  it("renders the table and the sheet without a residue line while it fails", async () => {
    chainStateRead.failure = "error";
    queryEventPage.mockResolvedValue(pageOf([flooredOutflowEvent()]));

    renderScreen();
    await openTheOnlyRow();

    expectSheetWithoutResidue();
  });
});

describe("ActivityScreen while the sources read is unresolved", () => {
  it("leaves a source the stored set cannot confirm unqualified while it is pending", async () => {
    sourcesRead.failure = "pending";
    queryEventPage.mockResolvedValue(
      pageOf([flooredOutflowEvent({ sourceId: "src_gone" })]),
    );

    renderScreen();

    const row = await screen.findByTestId("activity-row");
    expect(row).toHaveTextContent("Cold wallet");
    expect(row).not.toHaveTextContent("removed source");
  });

  it("leaves a source the stored set cannot confirm unqualified when the read fails", async () => {
    sourcesRead.failure = "error";
    queryEventPage.mockResolvedValue(
      pageOf([flooredOutflowEvent({ sourceId: "src_gone" })]),
    );

    renderScreen();

    const row = await screen.findByTestId("activity-row");
    expect(row).toHaveTextContent("Cold wallet");
    expect(row).not.toHaveTextContent("removed source");
  });

  it("marks that source once the read settles without it", async () => {
    queryEventPage.mockResolvedValue(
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
    queryEventPage.mockResolvedValue(pageOf([flooredOutflowEvent()]));

    renderScreen();
    await openTheOnlyRow();

    expect(
      await screen.findByTestId("activity-detail-residue"),
    ).toHaveTextContent(
      "This figure is the 100,000 sats of rows this wallet spent. The wallet's own outputs of the same transaction sum to 104,500, more than those rows, and the transaction's fee is 500 sats.",
    );
  });

  it("renders the sheet without a residue line when a restore left the chain state empty", async () => {
    queryEventPage.mockResolvedValue(pageOf([flooredOutflowEvent()]));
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

describe("ActivityScreen pagination presentation", () => {
  it("makes the ledger card the pager's query container and mounts one pagination landmark", async () => {
    queryEventPage.mockResolvedValue(pageOf([], 25));

    renderScreen();
    expect(await screen.findByTestId("activity-empty")).toBeInTheDocument();

    const card = screen.getByTestId("activity-ledger-card");
    expect(card).toHaveClass("@container/ledger", "overflow-clip");
    const landmarks = screen.getAllByRole("navigation", { name: "Pagination" });
    expect(landmarks).toHaveLength(1);
    expect(card).toContainElement(landmarks[0]);
  });
});

describe("ActivityScreen URL paging", () => {
  it("drives the offset query from the page param beside type and order", async () => {
    navigation.search = "type=disposal&page=2";
    queryEventPage.mockResolvedValue(pageOf([], 25));

    renderScreen();

    expect(await screen.findByTestId("activity-empty")).toBeInTheDocument();
    expect(screen.getByTestId("pagination-page")).toHaveTextContent(
      "Page 2 of 2",
    );
    expect(queryEventPage).toHaveBeenCalledWith(
      expect.objectContaining({
        page: 2,
        pageSize: 20,
        order: "desc",
        type: "disposal",
      }),
    );
    expect(navigation.replace).not.toHaveBeenCalled();
  });

  for (const invalid of ["abc", "0", "-1", "1.5"]) {
    it(`falls back to page 1 for an invalid page value (${invalid})`, async () => {
      navigation.search = `type=disposal&order=asc&page=${invalid}`;
      queryEventPage.mockResolvedValue(pageOf([], 0));

      renderScreen();

      expect(await screen.findByTestId("activity-empty")).toBeInTheDocument();
      expect(screen.getByTestId("pagination-page")).toHaveTextContent(
        "Page 1 of 1",
      );
      expect(queryEventPage).toHaveBeenCalledWith(
        expect.objectContaining({
          page: 1,
          pageSize: 20,
          order: "asc",
          type: "disposal",
        }),
      );
      expect(navigation.replace).not.toHaveBeenCalled();
    });
  }

  it("clamps a page past the end to the last page with the URL replaced", async () => {
    navigation.search = "type=disposal&page=99";
    queryEventPage.mockImplementation(async (query: { page?: number }) =>
      query.page === 2 ? pageOf([flooredOutflowEvent()], 25) : pageOf([], 25),
    );

    renderScreen();

    expect(await screen.findByTestId("activity-row")).toBeInTheDocument();
    expect(screen.getByTestId("pagination-page")).toHaveTextContent(
      "Page 2 of 2",
    );
    expect(navigation.replace).toHaveBeenCalledTimes(1);
    expect(navigation.replace).toHaveBeenCalledWith(
      "/activity?type=disposal&page=2",
      { scroll: false },
    );
  });

  it("clamps to page 1 with the empty state when the filtered total is zero", async () => {
    navigation.search = "page=5";
    queryEventPage.mockResolvedValue(pageOf([], 0));

    renderScreen();

    expect(await screen.findByTestId("activity-empty")).toBeInTheDocument();
    expect(screen.getByTestId("pagination-page")).toHaveTextContent(
      "Page 1 of 1",
    );
    expect(navigation.replace).toHaveBeenCalledWith("/activity", {
      scroll: false,
    });
  });

  it("removes the page param when the order is toggled", async () => {
    navigation.search = "page=2";
    queryEventPage.mockResolvedValue(pageOf([flooredOutflowEvent()], 25));

    renderScreen();

    fireEvent.click(
      await screen.findByRole("button", { name: "Toggle sort direction" }),
    );

    expect(navigation.replace).toHaveBeenCalledWith("/activity?order=asc", {
      scroll: false,
    });
  });
});

describe("ActivityScreen source filter", () => {
  const twoStoredSources = (): Source[] => [
    storedWallet,
    { ...storedWallet, id: "src_other", label: "Other account" },
  ];

  it("passes the URL sourceId to the page query and shows it in the selector", async () => {
    navigation.search = "sourceId=wallet_floor&page=2";
    queryEventPage.mockResolvedValue(pageOf([flooredOutflowEvent()], 25));

    renderScreen();

    expect(await screen.findByTestId("activity-row")).toBeInTheDocument();
    expect(queryEventPage).toHaveBeenCalledWith(
      expect.objectContaining({ sourceId: "wallet_floor", page: 2 }),
    );
    expect(screen.getByTestId("activity-source-filter")).toHaveTextContent(
      "Ledger",
    );
    expect(screen.getByTestId("activity-type-filter")).toHaveTextContent(
      "All types",
    );
  });

  it("lists stored sources only beside all sources", async () => {
    sourcesRead.rows = twoStoredSources();
    queryEventPage.mockResolvedValue(pageOf([flooredOutflowEvent()]));

    renderScreen();

    fireEvent.click(await screen.findByTestId("activity-source-filter"));

    expect(
      (await screen.findAllByRole("option")).map(
        (option) => option.textContent,
      ),
    ).toEqual(["All sources", "Ledger", "Other account"]);
  });

  it("writes the chosen sourceId to the URL and removes the page param", async () => {
    sourcesRead.rows = twoStoredSources();
    navigation.search = "page=2";
    queryEventPage.mockResolvedValue(pageOf([flooredOutflowEvent()], 25));

    renderScreen();

    fireEvent.click(await screen.findByTestId("activity-source-filter"));
    const option = await screen.findByRole("option", { name: "Other account" });
    fireEvent.pointerDown(option, { pointerType: "mouse", button: 0 });
    fireEvent.click(option);

    expect(navigation.replace).toHaveBeenCalledWith(
      "/activity?sourceId=src_other",
      { scroll: false },
    );
  });

  it("falls back to all sources for a stale sourceId, leaving other params alone", async () => {
    navigation.search = "type=disposal&order=asc&page=2&sourceId=src_gone";
    queryEventPage.mockResolvedValue(pageOf([], 25));

    renderScreen();

    expect(await screen.findByTestId("activity-empty")).toBeInTheDocument();
    expect(screen.getByTestId("pagination-page")).toHaveTextContent(
      "Page 2 of 2",
    );
    expect(queryEventPage).toHaveBeenCalledWith(
      expect.objectContaining({ type: "disposal", order: "asc", page: 2 }),
    );
    await waitFor(() => {
      expect(
        queryEventPage.mock.calls.some(
          (call) => call[0] !== undefined && !("sourceId" in call[0]),
        ),
      ).toBe(true);
    });
    await waitFor(() => {
      expect(screen.getByTestId("activity-source-filter")).toHaveTextContent(
        "All sources",
      );
    });
    expect(navigation.replace).not.toHaveBeenCalled();
  });

  it("names a by-id counterpart absent from the fetched page", async () => {
    sourcesRead.rows = makeDemoSources();
    const { inflow } = pairedDemoTransfer(makeDemoLedgerEvents());

    queryEventPage.mockResolvedValue(pageOf([inflow]));

    renderScreen();

    await waitFor(() => {
      expect(screen.getByTestId("activity-row")).toHaveTextContent(
        "Strike → Cold storage",
      );
    });
  });
});

describe("ActivityScreen date filters", () => {
  const lastQuery = (): Record<string, unknown> =>
    queryEventPage.mock.calls.at(-1)?.[0] as Record<string, unknown>;

  it("passes local-day bounds conjunctively and seeds both controls", async () => {
    navigation.search =
      "type=disposal&order=asc&page=2&sourceId=wallet_floor&from=2026-03-10&to=2026-03-12";
    queryEventPage.mockResolvedValue(pageOf([], 25));

    renderScreen();

    expect(await screen.findByTestId("activity-empty")).toBeInTheDocument();
    expect(lastQuery()).toEqual(
      expect.objectContaining({
        type: "disposal",
        order: "asc",
        page: 2,
        sourceId: "wallet_floor",
        from: new Date(2026, 2, 10).getTime(),
        to: new Date(2026, 2, 13).getTime(),
      }),
    );
    expect(screen.getByLabelText("From date")).toHaveValue("2026-03-10");
    expect(screen.getByLabelText("To date")).toHaveValue("2026-03-12");
    expect(screen.getByTestId("activity-from-filter").tagName).toBe("INPUT");
    expect(screen.getByTestId("activity-to-filter")).toHaveAttribute(
      "type",
      "date",
    );
  });

  it("shows the empty state for an inverted range without rewriting bounds", async () => {
    navigation.search = "from=2026-03-12&to=2026-03-10";
    queryEventPage.mockResolvedValue(pageOf([], 0));

    renderScreen();

    expect(await screen.findByTestId("activity-empty")).toBeInTheDocument();
    expect(screen.queryByTestId("activity-error-card")).not.toBeInTheDocument();
    expect(lastQuery()).toEqual(
      expect.objectContaining({
        from: new Date(2026, 2, 12).getTime(),
        to: new Date(2026, 2, 11).getTime(),
      }),
    );
    expect(navigation.replace).not.toHaveBeenCalled();
  });

  it("ignores an unparseable from bound while the to bound still applies", async () => {
    navigation.search = "from=not-a-date&to=2026-03-12";
    queryEventPage.mockResolvedValue(pageOf([], 0));

    renderScreen();

    expect(await screen.findByTestId("activity-empty")).toBeInTheDocument();
    expect(lastQuery()).not.toHaveProperty("from");
    expect(lastQuery().to).toBe(new Date(2026, 2, 13).getTime());
    expect(screen.getByLabelText("From date")).toHaveValue("");
  });

  it("ignores a non-existent to date while the from bound still applies", async () => {
    navigation.search = "from=2026-03-10&to=2026-02-30";
    queryEventPage.mockResolvedValue(pageOf([], 0));

    renderScreen();

    expect(await screen.findByTestId("activity-empty")).toBeInTheDocument();
    expect(lastQuery().from).toBe(new Date(2026, 2, 10).getTime());
    expect(lastQuery()).not.toHaveProperty("to");
    expect(screen.getByLabelText("To date")).toHaveValue("");
  });

  it("applies a one-sided from range with no upper bound", async () => {
    navigation.search = "from=2026-03-10";
    queryEventPage.mockResolvedValue(pageOf([], 0));

    renderScreen();

    expect(await screen.findByTestId("activity-empty")).toBeInTheDocument();
    expect(lastQuery().from).toBe(new Date(2026, 2, 10).getTime());
    expect(lastQuery()).not.toHaveProperty("to");
  });

  it("applies a one-sided to range with no lower bound", async () => {
    navigation.search = "to=2026-03-12";
    queryEventPage.mockResolvedValue(pageOf([], 0));

    renderScreen();

    expect(await screen.findByTestId("activity-empty")).toBeInTheDocument();
    expect(lastQuery().to).toBe(new Date(2026, 2, 13).getTime());
    expect(lastQuery()).not.toHaveProperty("from");
  });

  it("changing a date removes the page param and seeds both controls from the URL", async () => {
    navigation.search = "type=disposal&page=2&to=2026-03-12";
    queryEventPage.mockResolvedValue(pageOf([], 25));

    renderScreen();

    const fromInput = await screen.findByLabelText("From date");
    expect(screen.getByLabelText("To date")).toHaveValue("2026-03-12");
    fireEvent.change(fromInput, { target: { value: "2026-03-10" } });

    expect(navigation.replace).toHaveBeenCalledWith(
      "/activity?type=disposal&to=2026-03-12&from=2026-03-10",
      { scroll: false },
    );

    fireEvent.change(screen.getByLabelText("To date"), {
      target: { value: "2026-03-15" },
    });

    expect(navigation.replace).toHaveBeenLastCalledWith(
      "/activity?type=disposal&to=2026-03-15",
      { scroll: false },
    );
  });

  it("clearing a date omits its param and removes the page param", async () => {
    navigation.search = "page=3&from=2026-03-10";
    queryEventPage.mockResolvedValue(pageOf([], 25));

    renderScreen();

    fireEvent.change(await screen.findByLabelText("From date"), {
      target: { value: "" },
    });

    expect(navigation.replace).toHaveBeenCalledWith("/activity", {
      scroll: false,
    });
  });
});

describe("ActivityScreen no recorded basis filter", () => {
  const lastQuery = (): Record<string, unknown> =>
    queryEventPage.mock.calls.at(-1)?.[0] as Record<string, unknown>;

  it("passes the basis selection to the page query and shows it selected on the control (C8, C10)", async () => {
    navigation.search = "type=disposal&page=2&basis=noRecordedBasis";
    queryEventPage.mockResolvedValue(pageOf([], 25));

    renderScreen();

    expect(await screen.findByTestId("activity-empty")).toBeInTheDocument();
    expect(lastQuery()).toEqual(
      expect.objectContaining({
        basis: "noRecordedBasis",
        type: "disposal",
        page: 2,
        pageSize: 20,
      }),
    );
    const control = screen.getByTestId("activity-basis-filter");
    expect(control).toHaveTextContent("No recorded basis");
    expect(control).toHaveAttribute("aria-pressed", "true");
  });

  it("omits the basis selection when the parameter is absent (C8)", async () => {
    queryEventPage.mockResolvedValue(pageOf([], 0));

    renderScreen();

    expect(await screen.findByTestId("activity-empty")).toBeInTheDocument();
    expect(lastQuery()).not.toHaveProperty("basis");
    expect(screen.getByTestId("activity-basis-filter")).toHaveAttribute(
      "aria-pressed",
      "false",
    );
  });

  it("reads an unrecognised basis value as off, leaving siblings untouched and the URL unwritten (C8)", async () => {
    navigation.search =
      "type=disposal&order=asc&page=2&sourceId=wallet_floor&basis=bogus";
    queryEventPage.mockResolvedValue(pageOf([], 25));

    renderScreen();

    expect(await screen.findByTestId("activity-empty")).toBeInTheDocument();
    expect(lastQuery()).toEqual(
      expect.objectContaining({
        type: "disposal",
        order: "asc",
        page: 2,
        sourceId: "wallet_floor",
      }),
    );
    expect(lastQuery()).not.toHaveProperty("basis");
    expect(screen.getByTestId("activity-basis-filter")).toHaveAttribute(
      "aria-pressed",
      "false",
    );
    expect(navigation.replace).not.toHaveBeenCalled();
  });

  it("writes the basis parameter from the control and removes the page param (C8)", async () => {
    navigation.search = "type=disposal&page=2";
    queryEventPage.mockResolvedValue(pageOf([], 25));

    renderScreen();

    fireEvent.click(await screen.findByTestId("activity-basis-filter"));

    expect(navigation.replace).toHaveBeenCalledWith(
      "/activity?type=disposal&basis=noRecordedBasis",
      { scroll: false },
    );
  });

  it("clears the basis parameter from the control and removes the page param (C8)", async () => {
    navigation.search = "basis=noRecordedBasis&page=2";
    queryEventPage.mockResolvedValue(pageOf([], 25));

    renderScreen();

    fireEvent.click(await screen.findByTestId("activity-basis-filter"));

    expect(navigation.replace).toHaveBeenCalledWith("/activity", {
      scroll: false,
    });
  });

  it("clamps a past-the-end filtered page to page 1 with the empty state at a zero filtered total (C11)", async () => {
    navigation.search = "basis=noRecordedBasis&page=5";
    queryEventPage.mockResolvedValue(pageOf([], 0));

    renderScreen();

    expect(await screen.findByTestId("activity-empty")).toBeInTheDocument();
    expect(screen.getByTestId("pagination-page")).toHaveTextContent(
      "Page 1 of 1",
    );
    expect(navigation.replace).toHaveBeenCalledWith(
      "/activity?basis=noRecordedBasis",
      { scroll: false },
    );
  });

  it("initializes the ids selection from the URL beside the basis selection (C4)", async () => {
    navigation.search =
      "ids=evt_one&ids=evt_two&type=disposal&page=2&basis=noRecordedBasis";
    queryEventPage.mockResolvedValue(pageOf([], 25));

    renderScreen();

    expect(await screen.findByTestId("activity-empty")).toBeInTheDocument();
    expect(lastQuery()).toEqual(
      expect.objectContaining({
        ids: ["evt_one", "evt_two"],
        basis: "noRecordedBasis",
        type: "disposal",
        page: 2,
        pageSize: 20,
      }),
    );
    expect(screen.getByTestId("activity-basis-filter")).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    expect(navigation.replace).not.toHaveBeenCalled();
  });

  it("reads absent and empty ids values as no selection, leaving siblings untouched and the URL unwritten (C4)", async () => {
    navigation.search =
      "ids=&ids=&type=disposal&order=asc&page=2&sourceId=wallet_floor&basis=bogus";
    queryEventPage.mockResolvedValue(pageOf([], 25));

    renderScreen();

    expect(await screen.findByTestId("activity-empty")).toBeInTheDocument();
    expect(lastQuery()).toEqual(
      expect.objectContaining({
        type: "disposal",
        order: "asc",
        page: 2,
        sourceId: "wallet_floor",
      }),
    );
    expect(lastQuery()).not.toHaveProperty("ids");
    expect(lastQuery()).not.toHaveProperty("basis");
    expect(navigation.replace).not.toHaveBeenCalled();
  });

  it("keeps the ids parameters and removes page when a sibling selection changes (C4)", async () => {
    navigation.search = "ids=evt_one&ids=evt_two&page=2&basis=noRecordedBasis";
    queryEventPage.mockResolvedValue(pageOf([], 25));

    renderScreen();

    fireEvent.click(await screen.findByTestId("activity-basis-filter"));

    expect(navigation.replace).toHaveBeenCalledWith(
      "/activity?ids=evt_one&ids=evt_two",
      { scroll: false },
    );
  });

  it("clamps a past-the-end ids-filtered page to page 1 at a zero filtered total (C6)", async () => {
    navigation.search = "ids=evt_one&basis=noRecordedBasis&page=5";
    queryEventPage.mockResolvedValue(pageOf([], 0));

    renderScreen();

    expect(await screen.findByTestId("activity-empty")).toBeInTheDocument();
    expect(screen.getByTestId("pagination-page")).toHaveTextContent(
      "Page 1 of 1",
    );
    expect(navigation.replace).toHaveBeenCalledWith(
      "/activity?ids=evt_one&basis=noRecordedBasis",
      { scroll: false },
    );
  });

  it("re-fires the past-the-end clamp for a fresh ids selection on the same screen (C6)", async () => {
    navigation.search = "ids=evt_one&page=5";
    queryEventPage.mockResolvedValue(pageOf([], 0));
    const queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });
    const screenTree = (
      <NextIntlClientProvider locale="en" messages={messages}>
        <QueryClientProvider client={queryClient}>
          <ActivityScreen />
        </QueryClientProvider>
      </NextIntlClientProvider>
    );
    const { rerender } = render(screenTree);

    expect(await screen.findByTestId("activity-empty")).toBeInTheDocument();
    expect(navigation.replace).toHaveBeenCalledWith("/activity?ids=evt_one", {
      scroll: false,
    });
    navigation.replace.mockClear();
    navigation.search = "ids=evt_two&page=5";

    rerender(screenTree);

    await waitFor(() => {
      expect(navigation.replace).toHaveBeenCalledWith("/activity?ids=evt_two", {
        scroll: false,
      });
    });
  });

  it("keeps a matched pending inflow and a blank receipt as visible rows (C11)", async () => {
    const demo = makeDemoLedgerEvents();
    queryEventPage.mockResolvedValue(
      pageOf([pendingInflowEvent(demo), receiptWithoutAmount(demo)]),
    );

    renderScreen();

    expect((await screen.findAllByTestId("activity-row")).length).toBe(2);
  });
});

describe("ActivityScreen filters disclosure toggle", () => {
  const renderSettled = async () => {
    queryEventPage.mockResolvedValue(pageOf([], 25));
    renderScreen();
    await screen.findByTestId("activity-empty");
    return screen.getByTestId("activity-filter-toggle");
  };

  const expectNoActiveFilterCount = (toggle: HTMLElement) => {
    expect(toggle).toHaveAccessibleName("Filters");
    expect(
      screen.queryByTestId("activity-filter-toggle-count"),
    ).not.toBeInTheDocument();
  };

  it("speaks 5 and shows the count when all five validated filters are set (C7)", async () => {
    navigation.search =
      "type=disposal&sourceId=wallet_floor&from=2026-03-10&to=2026-03-12&basis=noRecordedBasis";
    const toggle = await renderSettled();
    expect(toggle).toHaveAccessibleName("Filters, 5 active filters");
    expect(
      screen.getByTestId("activity-filter-toggle-count"),
    ).toHaveTextContent("5");
  });

  it("speaks 1 when exactly one validated filter is set (C7)", async () => {
    navigation.search = "type=disposal";
    const toggle = await renderSettled();
    expect(toggle).toHaveAccessibleName("Filters, 1 active filter");
    expect(
      screen.getByTestId("activity-filter-toggle-count"),
    ).toHaveTextContent("1");
  });

  it("shows no count figure and claims no count when none are set (C8)", async () => {
    const toggle = await renderSettled();
    expectNoActiveFilterCount(toggle);
  });

  it("counts unrecognised values as zero (C9)", async () => {
    navigation.search = "type=bogus&basis=bogus&from=not-a-date&to=2026-02-30";
    const toggle = await renderSettled();
    expectNoActiveFilterCount(toggle);
  });

  it("counts a sourceId naming no stored account as zero (C10)", async () => {
    navigation.search = "sourceId=src_gone";
    const toggle = await renderSettled();
    expectNoActiveFilterCount(toggle);
  });

  it("never counts an ids selection on its own (C11)", async () => {
    navigation.search = "ids=evt_one&ids=evt_two";
    const toggle = await renderSettled();
    expectNoActiveFilterCount(toggle);
  });

  it("still counts one beside an ids selection (C11)", async () => {
    navigation.search = "ids=evt_one&type=disposal";
    const toggle = await renderSettled();
    expect(toggle).toHaveAccessibleName("Filters, 1 active filter");
  });

  it("wires aria-expanded across activations and aria-controls to the panel (C12)", async () => {
    const toggle = await renderSettled();
    expect(toggle).toHaveAttribute("aria-expanded", "false");
    const panelId = toggle.getAttribute("aria-controls");
    expect(panelId).not.toBeNull();
    const panel = screen.getByTestId("activity-filters-panel");
    expect(panel).toHaveAttribute("id", panelId);
    for (const testId of [
      "activity-type-filter",
      "activity-source-filter",
      "activity-from-filter",
      "activity-to-filter",
      "activity-basis-filter",
    ]) {
      expect(panel.querySelector(`[data-testid="${testId}"]`)).not.toBeNull();
    }
    fireEvent.click(toggle);
    expect(toggle).toHaveAttribute("aria-expanded", "true");
    fireEvent.click(toggle);
    expect(toggle).toHaveAttribute("aria-expanded", "false");
  });

  it("writes nothing to the URL when the toggle is activated (C13)", async () => {
    const toggle = await renderSettled();
    navigation.replace.mockClear();
    fireEvent.click(toggle);
    expect(navigation.replace).not.toHaveBeenCalled();
  });
});
