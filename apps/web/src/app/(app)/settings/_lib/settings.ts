export const THEME_OPTIONS = ["system", "light", "dark"] as const;

export type ThemeOption = (typeof THEME_OPTIONS)[number];

const DAY_MS = 86_400_000;

export const BACKUP_AGE_WARNING_DAYS = 3;

export const getBackupAgeDays = (lastBackupAt: number, now: number): number =>
  Math.max(0, Math.floor((now - lastBackupAt) / DAY_MS));
