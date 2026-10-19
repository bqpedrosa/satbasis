type DurabilityStorage = Pick<Storage, "getItem" | "setItem" | "removeItem">;

export type StorageDurabilityDeps = {
  storage: DurabilityStorage;
  persisted: () => Promise<boolean>;
  persist: () => Promise<boolean>;
};

export type StorageDurability = {
  noteStorageWrite: () => Promise<void>;
  forgetPersistenceRequest: () => void;
  hasAsked: () => boolean;
};

const PERSISTENCE_ASKED_KEY = "zk-sats.storage-persist-asked";

export const createStorageDurability = (
  deps: StorageDurabilityDeps,
): StorageDurability => {
  const hasAsked = (): boolean => {
    try {
      return deps.storage.getItem(PERSISTENCE_ASKED_KEY) !== null;
    } catch {
      return false;
    }
  };

  const markAsked = (): void => {
    try {
      deps.storage.setItem(PERSISTENCE_ASKED_KEY, "1");
    } catch {
      return;
    }
  };

  const noteStorageWrite = async (): Promise<void> => {
    if (hasAsked()) {
      return;
    }

    markAsked();

    try {
      if (await deps.persisted()) {
        return;
      }

      await deps.persist();
    } catch {
      return;
    }
  };

  const forgetPersistenceRequest = (): void => {
    deps.storage.removeItem(PERSISTENCE_ASKED_KEY);
  };

  return { forgetPersistenceRequest, hasAsked, noteStorageWrite };
};

const browserDeps = (): StorageDurabilityDeps => ({
  storage: window.localStorage,
  persisted: async () => (await navigator.storage?.persisted()) ?? false,
  persist: async () => (await navigator.storage?.persist()) ?? false,
});

let defaultDurability: StorageDurability | null = null;

const durability = (): StorageDurability => {
  defaultDurability ??= createStorageDurability(browserDeps());

  return defaultDurability;
};

export const noteStorageWrite = async (): Promise<void> => {
  if (typeof window === "undefined") {
    return;
  }

  try {
    await durability().noteStorageWrite();
  } catch {
    return;
  }
};

export const forgetPersistenceRequest = (): void => {
  if (typeof window === "undefined") {
    return;
  }

  durability().forgetPersistenceRequest();
};

export const hasAskedForPersistence = (): boolean =>
  typeof window !== "undefined" && durability().hasAsked();
