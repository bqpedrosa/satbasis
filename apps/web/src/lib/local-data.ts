import { writeLocaleCookie } from "./locale-cookie";
import { resetPreferences } from "./preferences-store";
import { clearSources } from "./sources-store";

type LocalDataClearer = () => void;

const clearers = new Set<LocalDataClearer>();

export const registerLocalDataClearer = (
  clear: LocalDataClearer,
): (() => void) => {
  clearers.add(clear);

  return () => {
    clearers.delete(clear);
  };
};

export const clearLocalData = (): void => {
  clearSources();
  resetPreferences();
  writeLocaleCookie(null);

  for (const clear of clearers) {
    clear();
  }
};
