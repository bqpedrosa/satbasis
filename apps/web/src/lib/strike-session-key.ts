const sessionKeys = new Map<string, string>();

const listeners = new Set<() => void>();

const notifySessionKeyChange = (): void => {
  for (const listener of [...listeners]) {
    listener();
  }
};

export const subscribeToSessionStrikeKeys = (
  listener: () => void,
): (() => void) => {
  listeners.add(listener);

  return () => {
    listeners.delete(listener);
  };
};

export const hasSessionStrikeKey = (sourceId: string): boolean =>
  sessionKeys.has(sourceId);

export const rememberStrikeKey = (sourceId: string, key: string): void => {
  sessionKeys.set(sourceId, key);
  notifySessionKeyChange();
};

export const readSessionStrikeKey = (sourceId: string): string | null =>
  sessionKeys.get(sourceId) ?? null;

export const forgetSessionStrikeKey = (sourceId: string): void => {
  if (sessionKeys.delete(sourceId)) {
    notifySessionKeyChange();
  }
};

export const forgetAllSessionStrikeKeys = (): void => {
  if (sessionKeys.size === 0) {
    return;
  }

  sessionKeys.clear();
  notifySessionKeyChange();
};
