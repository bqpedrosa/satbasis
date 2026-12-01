import { makeDemoLedgerEvents } from "@zk-sats/core/fixtures";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { LOCALE_COOKIE } from "@/i18n";
import {
  getPreferences,
  resetPreferences,
  setPreferences,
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
import { db } from "@/lib/db/client";
import { resetSourceStore } from "@/mocks/source-store";
import { makeStatementRecord } from "../test/backup-fixtures";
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
