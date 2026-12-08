import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  getPreferences,
  getServerPreferences,
  resetPreferences,
  setCurrency,
  setLastBackupAt,
  subscribe,
} from "./preferences-store";

const STORAGE_KEY = "zk-sats.preferences";

const readStorage = (): unknown => {
  const raw = window.localStorage.getItem(STORAGE_KEY);

  return raw === null ? null : JSON.parse(raw);
};

describe("preferences store", () => {
  beforeEach(() => {
    window.localStorage.clear();
    resetPreferences();
  });

  it("starts from the defaults", () => {
    expect(getPreferences()).toEqual({ currency: "USD", lastBackupAt: null });
    expect(getServerPreferences()).toEqual({
      currency: "USD",
      lastBackupAt: null,
    });
  });

  it("persists the display currency", () => {
    setCurrency("EUR");

    expect(getPreferences().currency).toBe("EUR");
    expect(readStorage()).toEqual({ currency: "EUR", lastBackupAt: null });
  });

  it("ignores a currency change that repeats the current value", () => {
    const listener = vi.fn();
    const unsubscribe = subscribe(listener);

    setCurrency("USD");

    expect(listener).not.toHaveBeenCalled();

    unsubscribe();
  });

  it("persists the last backup timestamp", () => {
    setLastBackupAt(1_700_000_000_000);

    expect(getPreferences().lastBackupAt).toBe(1_700_000_000_000);
    expect(readStorage()).toEqual({
      currency: "USD",
      lastBackupAt: 1_700_000_000_000,
    });
  });

  it("notifies subscribers on change", () => {
    const listener = vi.fn();
    const unsubscribe = subscribe(listener);

    setCurrency("EUR");
    resetPreferences();

    expect(listener).toHaveBeenCalledTimes(2);

    unsubscribe();
  });

  it("clears the stored preferences on reset", () => {
    setCurrency("EUR");
    resetPreferences();

    expect(window.localStorage.getItem(STORAGE_KEY)).toBeNull();
    expect(getPreferences().currency).toBe("USD");
  });

  it("falls back to the defaults when the stored value is unreadable", async () => {
    window.localStorage.setItem(STORAGE_KEY, "{ not json");
    vi.resetModules();

    const store = await import("./preferences-store");

    expect(store.getPreferences()).toEqual({
      currency: "USD",
      lastBackupAt: null,
    });
  });

  it("reads the Storage installed by the setup, and a key never written reads null", async () => {
    window.localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({ currency: "EUR", lastBackupAt: 42 }),
    );
    vi.resetModules();

    const store = await import("./preferences-store");

    expect(store.getPreferences()).toEqual({
      currency: "EUR",
      lastBackupAt: 42,
    });
    expect(
      window.localStorage.getItem("zk-sats.preferences.never-written"),
    ).toBeNull();
    expect(globalThis.localStorage).toBe(window.localStorage);
    expect(window.Storage.name).toBe("MemoryStorage");
  });

  it("falls back to the default currency when the stored currency is unknown", async () => {
    window.localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({ currency: "GBP", lastBackupAt: 123 }),
    );
    vi.resetModules();

    const store = await import("./preferences-store");

    expect(store.getPreferences()).toEqual({
      currency: "USD",
      lastBackupAt: 123,
    });
  });
});
