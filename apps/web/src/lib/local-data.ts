import { writeLocaleCookie } from "./locale-cookie";
import { resetPreferences } from "./preferences-store";

export type LocalDataClearPart =
  | "preferences"
  | "locale"
  | "ledger"
  | "deposits"
  | "sources"
  | "statements"
  | "reconciliations"
  | "strikeKeys"
  | "chainState"
  | "prices"
  | "fxSeries"
  | "persistence";

type LocalDataClearer = () => void | Promise<void>;

const clearers = new Map<LocalDataClearPart, LocalDataClearer>();

export class LocalDataClearError extends Error {
  readonly removed: readonly LocalDataClearPart[];

  constructor(removed: readonly LocalDataClearPart[], cause?: unknown) {
    super("Local data could not be cleared", { cause });
    this.name = "LocalDataClearError";
    this.removed = removed;
  }
}

export const isLocalDataClearError = (
  error: unknown,
): error is LocalDataClearError => error instanceof LocalDataClearError;

export const registerLocalDataClearer = (
  part: LocalDataClearPart,
  clear: LocalDataClearer,
): (() => void) => {
  clearers.set(part, clear);

  return () => {
    if (clearers.get(part) === clear) {
      clearers.delete(part);
    }
  };
};

type LocalDataClearedListener = () => void;

const clearedListeners = new Set<LocalDataClearedListener>();

export const subscribeToLocalDataCleared = (
  listener: LocalDataClearedListener,
): (() => void) => {
  clearedListeners.add(listener);

  return () => {
    clearedListeners.delete(listener);
  };
};

const restoredListeners = new Set<LocalDataClearedListener>();

export const subscribeToLocalDataRestored = (
  listener: LocalDataClearedListener,
): (() => void) => {
  restoredListeners.add(listener);

  return () => {
    restoredListeners.delete(listener);
  };
};

export const notifyLocalDataRestored = (): void => {
  for (const listener of restoredListeners) {
    listener();
  }
};

clearers.set("preferences", resetPreferences);
clearers.set("locale", () => writeLocaleCookie(null));

export const clearLocalData = async (): Promise<void> => {
  const removed: LocalDataClearPart[] = [];

  for (const [part, clear] of clearers) {
    try {
      await clear();
    } catch (error) {
      throw new LocalDataClearError(removed, error);
    }

    removed.push(part);
  }

  for (const listener of clearedListeners) {
    listener();
  }
};
