import { type Currency, SUPPORTED_CURRENCIES } from "@satbasis/core";
import { DEFAULT_CURRENCY } from "./currency";

const STORAGE_KEY = "zk-sats.preferences";

export type Preferences = {
  currency: Currency;
  lastBackupAt: number | null;
};

const DEFAULT_PREFERENCES: Preferences = {
  currency: DEFAULT_CURRENCY,
  lastBackupAt: null,
};

const listeners = new Set<() => void>();

const isCurrency = (value: unknown): value is Currency =>
  typeof value === "string" &&
  (SUPPORTED_CURRENCIES as readonly string[]).includes(value);

const parseStored = (raw: string | null): Preferences => {
  if (raw === null) {
    return DEFAULT_PREFERENCES;
  }

  try {
    const parsed = JSON.parse(raw) as Partial<Preferences>;

    return {
      currency: isCurrency(parsed.currency)
        ? parsed.currency
        : DEFAULT_CURRENCY,
      lastBackupAt:
        typeof parsed.lastBackupAt === "number" ? parsed.lastBackupAt : null,
    };
  } catch {
    return DEFAULT_PREFERENCES;
  }
};

const readStored = (): Preferences => {
  if (typeof window === "undefined") {
    return DEFAULT_PREFERENCES;
  }

  return parseStored(window.localStorage.getItem(STORAGE_KEY));
};

let preferences: Preferences = readStored();

const emit = (): void => {
  for (const listener of listeners) {
    listener();
  }
};

const persist = (value: Preferences): void => {
  if (typeof window === "undefined") {
    return;
  }

  window.localStorage.setItem(STORAGE_KEY, JSON.stringify(value));
};

export const subscribe = (listener: () => void): (() => void) => {
  listeners.add(listener);

  return () => {
    listeners.delete(listener);
  };
};

export const getPreferences = (): Preferences => preferences;

export const getServerPreferences = (): Preferences => DEFAULT_PREFERENCES;

export const setPreferences = (next: Partial<Preferences>): void => {
  const updated = { ...preferences, ...next };

  persist(updated);
  preferences = updated;
  emit();
};

export const setCurrency = (currency: Currency): void => {
  if (preferences.currency === currency) {
    return;
  }

  setPreferences({ currency });
};

export const setLastBackupAt = (lastBackupAt: number): void => {
  setPreferences({ lastBackupAt });
};

export const resetPreferences = (): void => {
  preferences = DEFAULT_PREFERENCES;

  if (typeof window !== "undefined") {
    window.localStorage.removeItem(STORAGE_KEY);
  }

  emit();
};
