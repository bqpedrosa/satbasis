import {
  type Address,
  type ChainStateUtxo,
  makeAddressId,
  makeUtxoId,
} from "@satbasis/core";
import { makeDemoLedgerEvents, makeDemoSources } from "@satbasis/core/fixtures";
import { act, render, screen, waitFor } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  clearLocalData,
  hasAskedForPersistence,
  noteStorageWrite,
} from "@/lib";
import {
  appendFxSeries,
  clearChainState,
  clearDeposits,
  clearFxSeries,
  ledgerRepository,
  listAddresses,
  listDeposits,
  listStatements,
  listUtxos,
  readFxSeries,
  readPriceSeries,
  recordAddresses,
  recordUtxos,
  savePriceSeries,
  saveStatements,
  sourceRepository,
  upsertDeposits,
} from "@/lib/db";
import { db } from "@/lib/db/client";
import messages from "../../messages/en.json";
import { makeStatementRecord } from "../test/backup-fixtures";
import { createDeferred } from "../test/create-deferred";
import { expectGateState } from "../test/gate";
import { LocalStoreProvider } from "./local-store-provider";

const WALLET_ID = "src_wallet";

const DEPOSIT = {
  transactionId: "c0ffee00-0000-4000-8000-000000000001",
  occurredAt: 1_685_620_800_000,
  settlementCurrency: "EUR",
  amountMinor: 10_000,
};

const FX_SERIES = {
  baseCurrency: "EUR" as const,
  quoteCurrency: "USD" as const,
  points: [{ timestamp: 1_700_000_000_000, rate: 1.1 }],
};

const PRICE_ROW = {
  currency: "USD" as const,
  points: [{ timestamp: 1_700_000_000_000, price: 90_000 }],
  fetchedAt: 1_700_000_000_000,
  spotTimestamp: 1_700_000_000_000,
};

const makeAddress = (): Address => ({
  id: makeAddressId({ walletId: WALLET_ID, chain: 0, index: 0 }),
  walletId: WALLET_ID,
  chain: 0,
  index: 0,
  address: "bc1qaddress0",
  derivationPath: "m/84'/0'/0'/0/0",
  used: true,
});

const makeUtxo = (): ChainStateUtxo => ({
  id: makeUtxoId({ walletId: WALLET_ID, txid: "tx1", vout: 0 }),
  walletId: WALLET_ID,
  addressId: makeAddressId({ walletId: WALLET_ID, chain: 0, index: 0 }),
  txid: "tx1",
  vout: 0,
  valueSats: 50_000,
  blockHeight: 800_000,
  blockTime: 1_700_000_000_000,
  linkedEventId: null,
  spentByTxid: null,
  spentBlockHeight: null,
  spentBlockTime: null,
  spentFeeSats: null,
});

const renderProvider = (demo = true) =>
  render(
    <NextIntlClientProvider locale="en" messages={messages}>
      <LocalStoreProvider demo={demo}>
        <p>ready</p>
      </LocalStoreProvider>
    </NextIntlClientProvider>,
  );

beforeEach(async () => {
  window.localStorage.clear();
  await ledgerRepository.clear();
  await sourceRepository.clear();
  await clearDeposits();
  await clearChainState();
  await db.statements.clear();
  await clearFxSeries();
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe("LocalStoreProvider", () => {
  it("seeds the demo fixtures before rendering children", async () => {
    renderProvider();

    expectGateState("starting");
    expect(screen.queryByText("ready")).not.toBeInTheDocument();
    expect(await screen.findByText("ready")).toBeInTheDocument();
    expectGateState("ready");
    expect(await ledgerRepository.listEvents()).toHaveLength(30);
    expect(await sourceRepository.listSources()).toHaveLength(3);
  });

  it("renders children immediately outside demo mode without seeding", async () => {
    renderProvider(false);

    expect(screen.getByText("ready")).toBeInTheDocument();
    expect(await ledgerRepository.listEvents()).toEqual([]);
    expect(await sourceRepository.listSources()).toEqual([]);
  });

  it("names the demo seed when it rejects instead of rendering nothing", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    vi.spyOn(ledgerRepository, "listEvents").mockRejectedValue(
      new Error("QuotaExceededError"),
    );

    renderProvider();

    const alert = await screen.findByTestId("demo-seed-error");

    expect(alert).toHaveTextContent(messages.Errors.demoSeedFailed);
    expect(screen.queryByText("ready")).not.toBeInTheDocument();
    expect(screen.queryByTestId("mock-start-error")).not.toBeInTheDocument();
  });

  it("says the demo data is not loaded yet when the seed has not settled after the wait", () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    vi.spyOn(ledgerRepository, "listEvents").mockReturnValue(
      new Promise<never>(() => undefined),
    );

    renderProvider();

    act(() => {
      vi.advanceTimersByTime(3_999);
    });

    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expect(screen.queryByText("ready")).not.toBeInTheDocument();

    act(() => {
      vi.advanceTimersByTime(1);
    });

    const alert = screen.getByTestId("demo-seed-stalled");

    expectGateState("stalled");
    expect(screen.getAllByRole("alert")).toHaveLength(1);
    expect(alert).toHaveTextContent(messages.Errors.demoSeedStalled);
    expect(screen.queryByText("ready")).not.toBeInTheDocument();
  });

  it("shows the app and never the stalled state when the seed settles before the wait", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    const seedRead = createDeferred();
    vi.spyOn(ledgerRepository, "listEvents").mockReturnValue(
      seedRead.promise.then(() => makeDemoLedgerEvents()),
    );
    vi.spyOn(sourceRepository, "listSources").mockResolvedValue(
      makeDemoSources(),
    );

    renderProvider();

    act(() => {
      vi.advanceTimersByTime(1_000);
    });

    await act(async () => {
      seedRead.resolve();
      await new Promise((resolve) => {
        setImmediate(resolve);
      });
    });

    expect(screen.getByText("ready")).toBeInTheDocument();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();

    act(() => {
      vi.advanceTimersByTime(4_000);
    });

    expect(screen.getByText("ready")).toBeInTheDocument();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("replaces the stalled state with the app when a late seed settles", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    const seedRead = createDeferred();
    vi.spyOn(ledgerRepository, "listEvents").mockReturnValue(
      seedRead.promise.then(() => makeDemoLedgerEvents()),
    );
    vi.spyOn(sourceRepository, "listSources").mockResolvedValue(
      makeDemoSources(),
    );

    renderProvider();

    act(() => {
      vi.advanceTimersByTime(4_000);
    });

    expect(screen.getByTestId("demo-seed-stalled")).toBeInTheDocument();

    await act(async () => {
      seedRead.resolve();
      await new Promise((resolve) => {
        setImmediate(resolve);
      });
    });

    expect(screen.getByText("ready")).toBeInTheDocument();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("clears the pending wait when the provider unmounts before the seed settles", () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    vi.spyOn(ledgerRepository, "listEvents").mockReturnValue(
      new Promise<never>(() => undefined),
    );

    const { unmount } = renderProvider();

    expect(vi.getTimerCount()).toBe(1);

    unmount();

    expect(vi.getTimerCount()).toBe(0);

    act(() => {
      vi.advanceTimersByTime(4_000);
    });

    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("never reaches the stalled state outside demo mode", () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });

    renderProvider(false);

    expect(screen.getByText("ready")).toBeInTheDocument();

    act(() => {
      vi.advanceTimersByTime(4_000);
    });

    expect(screen.getByText("ready")).toBeInTheDocument();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("does not ask the browser to keep storage while seeding the demo", async () => {
    renderProvider();

    await screen.findByText("ready");

    expect(hasAskedForPersistence()).toBe(false);
  });

  it("clears the persistence request on delete-all so the next write asks", async () => {
    renderProvider(false);

    await noteStorageWrite();
    expect(hasAskedForPersistence()).toBe(true);

    await clearLocalData();

    expect(hasAskedForPersistence()).toBe(false);
  });

  it("clears every local store when local data is deleted", async () => {
    await ledgerRepository.upsertEvents(makeDemoLedgerEvents());
    await sourceRepository.upsertSources(makeDemoSources());
    await upsertDeposits([DEPOSIT]);
    await recordAddresses([makeAddress()]);
    await recordUtxos([makeUtxo()]);
    await saveStatements([makeStatementRecord()]);
    await savePriceSeries(PRICE_ROW);

    renderProvider(false);

    await waitFor(() => {
      expect(screen.getByText("ready")).toBeInTheDocument();
    });

    expect(await listDeposits()).toEqual([DEPOSIT]);
    expect(await listAddresses(WALLET_ID)).toHaveLength(1);
    expect(await listUtxos(WALLET_ID)).toHaveLength(1);

    await clearLocalData();

    expect(await ledgerRepository.listEvents()).toEqual([]);
    expect(await sourceRepository.listSources()).toEqual([]);
    expect(await listDeposits()).toEqual([]);
    expect(await listAddresses(WALLET_ID)).toEqual([]);
    expect(await listUtxos(WALLET_ID)).toEqual([]);
    expect(await listStatements()).toEqual([]);
    expect(await readPriceSeries("USD")).toBeNull();
  });

  it("C15 — clears the price cache on delete-all and keeps it cleared after a reopen", async () => {
    await savePriceSeries(PRICE_ROW);

    renderProvider(false);

    await waitFor(() => {
      expect(screen.getByText("ready")).toBeInTheDocument();
    });

    expect(await readPriceSeries("USD")).toEqual(PRICE_ROW);

    await clearLocalData();

    expect(await readPriceSeries("USD")).toBeNull();

    db.close();
    await db.open();

    expect(await readPriceSeries("USD")).toBeNull();
  });

  it("C8 — clears the FX cache on delete-all so the next read is cold, and keeps it cleared after a reopen", async () => {
    await appendFxSeries(FX_SERIES, 1_700_000_000_000);

    renderProvider(false);

    await waitFor(() => {
      expect(screen.getByText("ready")).toBeInTheDocument();
    });

    expect(await readFxSeries("EUR", "USD")).toEqual({
      ...FX_SERIES,
      fetchedAt: 1_700_000_000_000,
    });

    await clearLocalData();

    expect(await readFxSeries("EUR", "USD")).toBeNull();

    db.close();
    await db.open();

    expect(await readFxSeries("EUR", "USD")).toBeNull();
  });

  it("keeps the chain state cleared after a reload", async () => {
    await recordAddresses([makeAddress()]);
    await recordUtxos([makeUtxo()]);

    renderProvider(false);

    await waitFor(() => {
      expect(screen.getByText("ready")).toBeInTheDocument();
    });

    expect(await listAddresses(WALLET_ID)).toHaveLength(1);

    await clearLocalData();
    db.close();
    await db.open();

    expect(await listAddresses(WALLET_ID)).toEqual([]);
    expect(await listUtxos(WALLET_ID)).toEqual([]);
  });
});
