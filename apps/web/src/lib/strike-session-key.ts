const sessionKeys = new Map<string, string>();

export const rememberStrikeKey = (sourceId: string, key: string): void => {
  sessionKeys.set(sourceId, key);
};

export const readSessionStrikeKey = (sourceId: string): string | null =>
  sessionKeys.get(sourceId) ?? null;

export const forgetSessionStrikeKey = (sourceId: string): void => {
  sessionKeys.delete(sourceId);
};

export const forgetAllSessionStrikeKeys = (): void => {
  sessionKeys.clear();
};
