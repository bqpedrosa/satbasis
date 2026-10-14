import { makeDemoLedgerEvents } from "@zk-sats/core/fixtures";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { LOCALE_COOKIE } from "@/i18n";
import {
  addSource,
  getPreferences,
  listSources,
  resetPreferences,
  writeLocaleCookie,
} from "@/lib";
import { ledgerRepository, listEvents } from "@/lib/db";
import { db } from "@/lib/db/client";
import { clearLocalData, registerLocalDataClearer } from "./local-data";
import { resetSourcesStore } from "./sources-store";

describe("clearLocalData", () => {
  beforeEach(() => {
    resetSourcesStore();
    resetPreferences();
    writeLocaleCookie(null);
  });

  it("removes every source and resets the preferences", async () => {
    addSource({ kind: "wallet", label: "Ledger" });
    writeLocaleCookie("en");

    await clearLocalData();

    expect(listSources()).toEqual([]);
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
});
