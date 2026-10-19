import { describe, expect, it, vi } from "vitest";
import {
  createStorageDurability,
  type StorageDurabilityDeps,
} from "./storage-durability";

const ASKED_KEY = "zk-sats.storage-persist-asked";

const makeStorage = () => {
  const values = new Map<string, string>();

  return {
    getItem: (key: string): string | null => values.get(key) ?? null,
    setItem: (key: string, value: string): void => {
      values.set(key, value);
    },
    removeItem: (key: string): void => {
      values.delete(key);
    },
  };
};

const makeSeam = (overrides: Partial<StorageDurabilityDeps> = {}) => {
  const storage = makeStorage();
  const deps: StorageDurabilityDeps = {
    storage,
    persisted: vi.fn(async () => false),
    persist: vi.fn(async () => true),
    ...overrides,
  };

  return {
    deps,
    persist: vi.fn(deps.persist),
    persisted: vi.fn(deps.persisted),
    storage,
  };
};

describe("storage durability", () => {
  it("requests persistent storage once a write has succeeded", async () => {
    const { deps, persist } = makeSeam();
    const durability = createStorageDurability(deps);

    await durability.noteStorageWrite();

    expect(persist).toHaveBeenCalledOnce();
    expect(durability.hasAsked()).toBe(true);
  });

  it("does not ask a second time on a later write", async () => {
    const { deps, persist } = makeSeam();
    const durability = createStorageDurability(deps);

    await durability.noteStorageWrite();
    await durability.noteStorageWrite();
    await durability.noteStorageWrite();

    expect(persist).toHaveBeenCalledOnce();
  });

  it("remembers the request across a reload of the same device", async () => {
    const { deps, persist } = makeSeam();

    await createStorageDurability(deps).noteStorageWrite();

    const reloaded = createStorageDurability(deps);

    await reloaded.noteStorageWrite();

    expect(persist).toHaveBeenCalledOnce();
    expect(reloaded.hasAsked()).toBe(true);
  });

  it("skips the request when the browser already keeps the origin", async () => {
    const { deps, persist, persisted } = makeSeam({
      persisted: vi.fn(async () => true),
    });
    const durability = createStorageDurability(deps);

    await durability.noteStorageWrite();

    expect(persisted).toHaveBeenCalledOnce();
    expect(persist).not.toHaveBeenCalled();
    expect(durability.hasAsked()).toBe(true);
  });

  it("stays silent when the request is refused and never retries", async () => {
    const { deps, persist } = makeSeam({
      persist: vi.fn(async () => {
        throw new Error("permission denied");
      }),
    });
    const durability = createStorageDurability(deps);

    await expect(durability.noteStorageWrite()).resolves.toBeUndefined();
    await durability.noteStorageWrite();

    expect(persist).toHaveBeenCalledOnce();
    expect(durability.hasAsked()).toBe(true);
  });

  it("stays silent when asking whether the origin is persistent fails", async () => {
    const { deps, persist } = makeSeam({
      persisted: vi.fn(async () => {
        throw new Error("storage manager unavailable");
      }),
    });
    const durability = createStorageDurability(deps);

    await expect(durability.noteStorageWrite()).resolves.toBeUndefined();
    expect(persist).not.toHaveBeenCalled();
  });

  it("clears the flag on delete-all so the next write asks again", async () => {
    const { deps, persist } = makeSeam();
    const durability = createStorageDurability(deps);

    await durability.noteStorageWrite();
    durability.forgetPersistenceRequest();

    expect(durability.hasAsked()).toBe(false);

    await durability.noteStorageWrite();

    expect(persist).toHaveBeenCalledTimes(2);
  });

  it("forgets the request without asking for it", async () => {
    const { deps, persist } = makeSeam();
    const durability = createStorageDurability(deps);

    durability.forgetPersistenceRequest();

    expect(persist).not.toHaveBeenCalled();
    expect(durability.hasAsked()).toBe(false);
  });

  it("keeps the flag out of reach when the storage refuses to read", async () => {
    const { deps, persist } = makeSeam({
      storage: {
        getItem: () => {
          throw new Error("storage is blocked");
        },
        setItem: () => {
          throw new Error("storage is blocked");
        },
        removeItem: () => {
          return;
        },
      },
    });
    const durability = createStorageDurability(deps);

    await expect(durability.noteStorageWrite()).resolves.toBeUndefined();
    expect(persist).toHaveBeenCalled();
    expect(durability.hasAsked()).toBe(false);
  });

  it("writes the flag under its own key before the request settles", async () => {
    const storage = makeStorage();
    const persist = vi.fn(async () => {
      expect(storage.getItem(ASKED_KEY)).toBe("1");
      return true;
    });
    const durability = createStorageDurability({
      storage,
      persisted: async () => false,
      persist,
    });

    await durability.noteStorageWrite();

    expect(storage.getItem(ASKED_KEY)).toBe("1");
  });
});
