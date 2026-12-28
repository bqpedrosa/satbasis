import { makeDemoLedgerEvents } from "@satbasis/core/fixtures";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { LOCALE_COOKIE } from "@/i18n";
import {
  getPreferences,
  notifyLocalDataRestored,
  resetPreferences,
  setPreferences,
  subscribeToLocalDataRestored,
  writeLocaleCookie,
} from "@/lib";
import {
  clearDeposits,
  ledgerRepository,
  listDeposits,
  listEvents,
  listStatements,
  readReconciliation,
  readStrikeKey,
  reconciliationRepository,
  saveReconciliation,
  saveStatements,
  saveStrikeKey,
  sourceRepository,
  statementRepository,
  strikeKeyRepository,
  upsertDeposits,
} from "@/lib/db";
import { DATABASE_NAME, DEMO_DATABASE_NAME, db } from "@/lib/db/client";
import { DEMO_SEEDED_KEY } from "@/lib/db/database-names";
import { resetSourceStore } from "@/mocks/source-store";
import { makeSource, makeStatementRecord } from "../test/backup-fixtures";
import {
  ALL_STORE_NAMES,
  closeDemoStores,
  openDemoGraph,
  openRawDatabase,
  seedDemoAndRealStores,
  snapshotDatabase,
} from "../test/demo-store";
import { makeReconciliationRecord } from "../test/reconciliation-fixtures";
import {
  clearLocalData,
  isLocalDataClearError,
  type LocalDataClearError,
  registerLocalDataClearer,
} from "./local-data";
import { addSource, listSources } from "./sources-store";

let unregisterSourceClearer: () => void = () => {};

const DEPOSIT = {
  transactionId: "c0ffee00-0000-4000-8000-000000000001",
  occurredAt: 1_685_620_800_000,
  settlementCurrency: "EUR",
  amountMinor: 10_000,
};

type EmptiedAndReopened<T> = {
  read: () => Promise<T>;
  expected: T;
  unregister?: () => void;
};

const expectEmptiedAndSurvivesReopen = async <T>({
  read,
  expected,
  unregister,
}: EmptiedAndReopened<T>): Promise<void> => {
  await clearLocalData();

  expect(await read()).toEqual(expected);

  db.close();
  await db.open();

  expect(await read()).toEqual(expected);

  unregister?.();
};

const refuseClear = async (): Promise<LocalDataClearError> => {
  const error = await clearLocalData().catch((thrown: unknown) => thrown);

  if (!isLocalDataClearError(error)) {
    throw new Error("expected the clear to refuse with a report");
  }

  return error;
};

beforeEach(async () => {
  await resetSourceStore();
  resetPreferences();
  writeLocaleCookie(null);
  unregisterSourceClearer = registerLocalDataClearer(
    "sources",
    sourceRepository.clear,
  );
});

afterEach(() => {
  unregisterSourceClearer();
  vi.restoreAllMocks();
});

describe("clearLocalData", () => {
  it("removes every source and resets the preferences", async () => {
    await addSource({ kind: "wallet", label: "Ledger" });
    writeLocaleCookie("en");

    await clearLocalData();

    expect(await listSources()).toEqual([]);
    expect(getPreferences()).toEqual({ currency: "USD", lastBackupAt: null });
    expect(document.cookie).not.toContain(`${LOCALE_COOKIE}=`);
  });

  it("runs the registered clearers until they are unregistered", async () => {
    const clear = vi.fn();
    const unregister = registerLocalDataClearer("ledger", clear);

    await clearLocalData();

    expect(clear).toHaveBeenCalledOnce();

    unregister();
    await clearLocalData();

    expect(clear).toHaveBeenCalledOnce();
  });

  it("empties the ledger store and the deletion survives a reopen", async () => {
    await ledgerRepository.upsertEvents(makeDemoLedgerEvents());
    const unregister = registerLocalDataClearer(
      "ledger",
      ledgerRepository.clear,
    );

    await expectEmptiedAndSurvivesReopen({
      read: listEvents,
      expected: [],
      unregister,
    });
  });

  it("empties the sources store and the deletion survives a reopen", async () => {
    await addSource({ kind: "wallet", label: "Ledger" });

    await expectEmptiedAndSurvivesReopen({
      read: listSources,
      expected: [],
    });
  });

  it("empties the strike key store and the deletion survives a reopen", async () => {
    const unregister = registerLocalDataClearer(
      "strikeKeys",
      strikeKeyRepository.clear,
    );
    await saveStrikeKey("src_strike", "fake-strike-key-for-tests");

    await expectEmptiedAndSurvivesReopen({
      read: () => readStrikeKey("src_strike"),
      expected: null,
      unregister,
    });
  });

  it("empties the statement store and the deletion survives a reopen", async () => {
    const unregister = registerLocalDataClearer(
      "statements",
      statementRepository.clear,
    );
    await saveStatements([makeStatementRecord()]);

    await expectEmptiedAndSurvivesReopen({
      read: listStatements,
      expected: [],
      unregister,
    });
  });

  it("empties the reconciliation store and the deletion survives a reopen", async () => {
    const unregister = registerLocalDataClearer(
      "reconciliations",
      reconciliationRepository.clear,
    );
    await saveReconciliation(makeReconciliationRecord());

    await expectEmptiedAndSurvivesReopen({
      read: () => readReconciliation("src_strike"),
      expected: null,
      unregister,
    });
  });

  it("empties the deposits store and the deletion survives a reopen", async () => {
    const unregister = registerLocalDataClearer("deposits", clearDeposits);
    await upsertDeposits([DEPOSIT]);

    await expectEmptiedAndSurvivesReopen({
      read: listDeposits,
      expected: [],
      unregister,
    });
  });
});

describe("a clear that refuses part-way", () => {
  it("reports every clearer that completed before one refused", async () => {
    const unregisterLedger = registerLocalDataClearer(
      "ledger",
      ledgerRepository.clear,
    );
    const unregisterRefusing = registerLocalDataClearer("chainState", () => {
      throw new Error("quota exceeded");
    });

    const error = await refuseClear();

    expect(error.removed).toEqual([
      "preferences",
      "locale",
      "sources",
      "ledger",
    ]);

    unregisterLedger();
    unregisterRefusing();
  });

  it("reports nothing when the first clearer refuses", async () => {
    setPreferences({ currency: "EUR", lastBackupAt: 1_700_000_000_000 });
    writeLocaleCookie("en");
    vi.spyOn(Storage.prototype, "removeItem").mockImplementation(() => {
      throw new Error("quota exceeded");
    });

    const error = await refuseClear();

    expect(error.removed).toEqual([]);
    expect(window.localStorage.getItem("zk-sats.preferences")).toContain(
      '"currency":"EUR"',
    );
    expect(document.cookie).toContain(`${LOCALE_COOKIE}=en`);
  });

  it("names no part that did not run", async () => {
    const later = vi.fn();
    const unregisterRefusing = registerLocalDataClearer("strikeKeys", () => {
      throw new Error("quota exceeded");
    });
    const unregisterLater = registerLocalDataClearer("chainState", later);

    const error = await refuseClear();

    expect(error.removed).toEqual(["preferences", "locale", "sources"]);
    expect(later).not.toHaveBeenCalled();

    unregisterRefusing();
    unregisterLater();
  });
});

describe("the restore notification", () => {
  it("notifies subscribed listeners until they unsubscribe", () => {
    const listener = vi.fn();
    const unsubscribe = subscribeToLocalDataRestored(listener);

    notifyLocalDataRestored();
    expect(listener).toHaveBeenCalledTimes(1);

    unsubscribe();
    notifyLocalDataRestored();
    expect(listener).toHaveBeenCalledTimes(1);
  });

  it("clearLocalData does not emit the restore notification", async () => {
    const listener = vi.fn();
    const unsubscribe = subscribeToLocalDataRestored(listener);

    await clearLocalData();
    expect(listener).not.toHaveBeenCalled();

    unsubscribe();
  });
});

describe("clearLocalData with the demo store open", () => {
  it("empties the demo parts, keeps the demo-seeded flag and leaves the real store untouched", async () => {
    await openDemoGraph();
    const client = await import("./db/client");
    const demo = await openRawDatabase(DEMO_DATABASE_NAME);
    const raw = await openRawDatabase(DATABASE_NAME);
    const unregisters: (() => void)[] = [];

    try {
      expect(client.db.name).toBe(DEMO_DATABASE_NAME);

      const {
        clearLocalData: clearDemoLocalData,
        registerLocalDataClearer: registerDemoClearer,
      } = await import("./local-data");
      const repositories = await import("@/lib/db");
      const { seedDemoFixtures } = await import("./db/seed");

      unregisters.push(
        registerDemoClearer("ledger", repositories.ledgerRepository.clear),
        registerDemoClearer("deposits", repositories.clearDeposits),
        registerDemoClearer("sources", repositories.sourceRepository.clear),
        registerDemoClearer(
          "strikeKeys",
          repositories.strikeKeyRepository.clear,
        ),
        registerDemoClearer(
          "statements",
          repositories.statementRepository.clear,
        ),
        registerDemoClearer(
          "chainState",
          repositories.chainStateRepository.clear,
        ),
        registerDemoClearer("prices", repositories.clearPriceSeries),
        registerDemoClearer("fxSeries", repositories.clearFxSeries),
        registerDemoClearer(
          "reconciliations",
          repositories.reconciliationRepository.clear,
        ),
      );

      await seedDemoAndRealStores(
        demo,
        raw,
        {
          events: makeDemoLedgerEvents(),
          deposit: { ...DEPOSIT, settlementCurrency: "EUR" },
          wallet: makeSource({
            id: "src_demoonly_wallet",
            kind: "wallet",
            label: "Demo wallet",
          }),
          strike: makeSource({
            id: "src_demoonly_strike",
            kind: "strike",
            label: "Demo Strike",
          }),
          group: {
            id: "grp_demoonly",
            createdAt: 100,
            updatedAt: 100,
            outflowEventIds: ["evt_demoonly_out"],
            inflowEventIds: ["evt_demoonly_in"],
            redecidedInflowIds: [],
          },
          deletedEvents: [{ id: "evt_demoonly_gone", deletedAt: 120 }],
          statement: makeStatementRecord({
            sourceId: "src_demoonly_strike",
            fileName: "demoonly.csv",
          }),
          strikeKey: "demoonly-key",
          chain: {
            token: "demoonly",
            valueSats: 1_000,
            timestamp: 100,
            price: 90_000,
            rate: 1.1,
            coveredAt: 1_760_000_000_000,
          },
        },
        {
          events: makeDemoLedgerEvents(),
          deposit: {
            ...DEPOSIT,
            transactionId: "txn_realonly",
            settlementCurrency: "EUR",
          },
          wallet: makeSource({
            id: "src_realonly_wallet",
            kind: "wallet",
            label: "Real only wallet",
          }),
          strike: makeSource({
            id: "src_realonly_strike",
            kind: "strike",
            label: "Real only Strike",
          }),
          group: {
            id: "grp_realonly",
            createdAt: 200,
            updatedAt: 200,
            outflowEventIds: ["evt_realonly_out"],
            inflowEventIds: ["evt_realonly_in"],
            redecidedInflowIds: [],
          },
          deletedEvents: [{ id: "evt_realonly_gone", deletedAt: 220 }],
          statement: makeStatementRecord({
            sourceId: "src_realonly_strike",
            fileName: "realonly.csv",
          }),
          strikeKey: "realonly-key",
          chain: {
            token: "realonly",
            valueSats: 2_000,
            blockHeight: 800_001,
            timestamp: 200,
            price: 91_000,
            rate: 1.2,
            coveredAt: 1_760_000_000_001,
          },
        },
      );

      const realBefore = await snapshotDatabase(raw);

      window.localStorage.setItem(DEMO_SEEDED_KEY, "1");

      await clearDemoLocalData();

      for (const store of ALL_STORE_NAMES) {
        expect(await demo.table(store).toArray()).toEqual([]);
      }
      expect(window.localStorage.getItem(DEMO_SEEDED_KEY)).toBe("1");

      await seedDemoFixtures({ demo: true });

      expect(await demo.table("events").toArray()).toEqual([]);
      expect(await demo.table("sources").toArray()).toEqual([]);
      expect(window.localStorage.getItem(DEMO_SEEDED_KEY)).toBe("1");
      expect(await snapshotDatabase(raw)).toEqual(realBefore);
    } finally {
      for (const unregister of unregisters) {
        unregister();
      }
      window.localStorage.removeItem(DEMO_SEEDED_KEY);
      await closeDemoStores([demo, raw]);
    }
  });
});
