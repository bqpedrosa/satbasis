import { makeDemoLedgerEvents } from "@zk-sats/core/fixtures";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { LOCALE_COOKIE } from "@/i18n";
import { getPreferences, resetPreferences, writeLocaleCookie } from "@/lib";
import {
  ledgerRepository,
  listEvents,
  readStrikeKey,
  saveStrikeKey,
  sourceRepository,
  strikeKeyRepository,
} from "@/lib/db";
import { db } from "@/lib/db/client";
import { resetSourceStore } from "@/mocks/source-store";
import { clearLocalData, registerLocalDataClearer } from "./local-data";
import { addSource, listSources } from "./sources-store";

let unregisterSourceClearer: () => void = () => {};

beforeEach(async () => {
  await resetSourceStore();
  resetPreferences();
  writeLocaleCookie(null);
  unregisterSourceClearer = registerLocalDataClearer(sourceRepository.clear);
});

afterEach(() => {
  unregisterSourceClearer();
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
    const unregister = registerLocalDataClearer(clear);

    await clearLocalData();

    expect(clear).toHaveBeenCalledOnce();

    unregister();
    await clearLocalData();

    expect(clear).toHaveBeenCalledOnce();
  });

  it("empties the ledger store and the deletion survives a reopen", async () => {
    await ledgerRepository.upsertEvents(makeDemoLedgerEvents());
    const unregister = registerLocalDataClearer(ledgerRepository.clear);

    await clearLocalData();

    expect(await listEvents()).toEqual([]);

    db.close();
    await db.open();

    expect(await listEvents()).toEqual([]);

    unregister();
  });

  it("empties the sources store and the deletion survives a reopen", async () => {
    await addSource({ kind: "wallet", label: "Ledger" });

    await clearLocalData();

    expect(await listSources()).toEqual([]);

    db.close();
    await db.open();

    expect(await listSources()).toEqual([]);
  });

  it("empties the strike key store and the deletion survives a reopen", async () => {
    const unregister = registerLocalDataClearer(strikeKeyRepository.clear);
    await saveStrikeKey("src_strike", "fake-strike-key-for-tests");

    await clearLocalData();

    expect(await readStrikeKey("src_strike")).toBeNull();

    db.close();
    await db.open();

    expect(await readStrikeKey("src_strike")).toBeNull();

    unregister();
  });
});
