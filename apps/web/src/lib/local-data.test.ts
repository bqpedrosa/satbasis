// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from "vitest";
import { LOCALE_COOKIE } from "@/i18n";
import {
  addSource,
  getPreferences,
  listSources,
  resetPreferences,
  writeLocaleCookie,
} from "@/lib";
import { clearLocalData, registerLocalDataClearer } from "./local-data";
import { resetSourcesStore } from "./sources-store";

describe("clearLocalData", () => {
  beforeEach(() => {
    resetSourcesStore();
    resetPreferences();
    writeLocaleCookie(null);
  });

  it("removes every source and resets the preferences", () => {
    addSource({ kind: "wallet", label: "Ledger" });
    writeLocaleCookie("en");

    clearLocalData();

    expect(listSources()).toEqual([]);
    expect(getPreferences()).toEqual({ currency: "USD", lastBackupAt: null });
    expect(document.cookie).not.toContain(`${LOCALE_COOKIE}=`);
  });

  it("runs the registered clearers until they are unregistered", () => {
    const clear = vi.fn();
    const unregister = registerLocalDataClearer(clear);

    clearLocalData();

    expect(clear).toHaveBeenCalledOnce();

    unregister();
    clearLocalData();

    expect(clear).toHaveBeenCalledOnce();
  });
});
