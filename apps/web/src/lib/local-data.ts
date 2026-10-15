import { writeLocaleCookie } from "./locale-cookie";
import { resetPreferences } from "./preferences-store";

type LocalDataClearer = () => void | Promise<void>;

const clearers = new Set<LocalDataClearer>();

export const registerLocalDataClearer = (
  clear: LocalDataClearer,
): (() => void) => {
  clearers.add(clear);

  return () => {
    clearers.delete(clear);
  };
};

export const clearLocalData = async (): Promise<void> => {
  resetPreferences();
  writeLocaleCookie(null);

  for (const clear of clearers) {
    await clear();
  }
};
