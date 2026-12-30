import "fake-indexeddb/auto";
import type { Source } from "@satbasis/core";
import { beforeEach, describe, expect, it } from "vitest";
import { db } from "./client";
import {
  clearSources,
  listSources,
  listWalletDescriptors,
  readWalletDescriptor,
  recordWalletScanOutcome,
  removeSource,
  saveWalletSource,
  sourceRepository,
  upsertSources,
} from "./index";

const makeSource = (overrides: Partial<Source> = {}): Source => ({
  id: "src_test",
  createdAt: 100,
  updatedAt: 100,
  kind: "wallet",
  label: "Test wallet",
  status: "active",
  lastSyncedAt: 100,
  lastError: null,
  ...overrides,
});

beforeEach(async () => {
  await db.open();
  await clearSources();
});

describe("upsertSources and listSources", () => {
  it("round-trips every source field", async () => {
    const source = makeSource({
      id: "src_full",
      createdAt: 10,
      updatedAt: 20,
      kind: "strike",
      label: "Strike export",
      status: "error",
      lastSyncedAt: 30,
      lastError: "The node dropped the connection.",
    });

    await upsertSources([source]);

    expect(await listSources()).toEqual([source]);
  });

  it("round-trips a never-synced source with no error", async () => {
    const source = makeSource({
      id: "src_never",
      status: "disconnected",
      lastSyncedAt: null,
      lastError: null,
    });

    await upsertSources([source]);

    const [stored] = await listSources();

    expect(stored?.lastSyncedAt).toBeNull();
    expect(stored?.lastError).toBeNull();
  });

  it("replaces a repeated id rather than duplicating it", async () => {
    await upsertSources([makeSource({ id: "src_same", label: "First" })]);
    await upsertSources([makeSource({ id: "src_same", label: "Second" })]);

    const sources = await listSources();

    expect(sources).toHaveLength(1);
    expect(sources[0]?.label).toBe("Second");
  });

  it("orders the newest source first", async () => {
    await upsertSources([
      makeSource({ id: "src_old", createdAt: 100 }),
      makeSource({ id: "src_new", createdAt: 200 }),
    ]);

    expect((await listSources()).map((source) => source.id)).toEqual([
      "src_new",
      "src_old",
    ]);
  });

  it("hands out a copy rather than its own array", async () => {
    await upsertSources([makeSource({ id: "src_copy" })]);

    (await listSources()).pop();

    expect(await listSources()).toHaveLength(1);
  });
});

describe("saveWalletSource", () => {
  it("stores the descriptor without returning it from the list read", async () => {
    const descriptor = "descriptor-for-tests";
    const source = makeSource({ id: "src_wallet", kind: "wallet" });

    await saveWalletSource({ source, descriptor });

    const stored = await db.sources.get(source.id);
    expect(stored?.descriptor).toBe(descriptor);

    const [row] = await listSources();
    expect(Object.hasOwn(row as object, "descriptor")).toBe(false);
    expect(row).toEqual(source);
  });
});

describe("recordWalletScanOutcome", () => {
  it("keeps the descriptor and stamps a completed scan", async () => {
    const source = makeSource({
      id: "src_wallet",
      status: "syncing",
      lastSyncedAt: null,
      updatedAt: 100,
    });
    await saveWalletSource({ source, descriptor: "zpub-descriptor" });

    const updated = await recordWalletScanOutcome(source.id, {
      status: "active",
      lastError: null,
      at: 200,
    });

    expect(updated).toMatchObject({
      status: "active",
      lastError: null,
      lastSyncedAt: 200,
      updatedAt: 200,
    });
    expect((await db.sources.get(source.id))?.descriptor).toBe(
      "zpub-descriptor",
    );
  });

  it("never moves an existing sync time backwards", async () => {
    const source = makeSource({ id: "src_wallet", lastSyncedAt: 500 });
    await upsertSources([source]);

    const updated = await recordWalletScanOutcome(source.id, {
      status: "active",
      lastError: null,
      at: 200,
    });

    expect(updated?.lastSyncedAt).toBe(500);
    expect(updated?.updatedAt).toBe(200);
  });

  it("records a failure code and leaves the sync time where it was", async () => {
    const source = makeSource({ id: "src_wallet", lastSyncedAt: null });
    await saveWalletSource({ source, descriptor: "zpub-descriptor" });

    const updated = await recordWalletScanOutcome(source.id, {
      status: "error",
      lastError: "CHAIN_STATE_WRITE_FAILED",
      at: 300,
    });

    expect(updated).toMatchObject({
      status: "error",
      lastError: "CHAIN_STATE_WRITE_FAILED",
      lastSyncedAt: null,
    });
    expect((await db.sources.get(source.id))?.descriptor).toBe(
      "zpub-descriptor",
    );
  });

  it("reports no row for a source that is not stored", async () => {
    await expect(
      recordWalletScanOutcome("src_missing", {
        status: "active",
        lastError: null,
        at: 100,
      }),
    ).resolves.toBeNull();
  });
});

describe("listWalletDescriptors", () => {
  it("returns one record per source that carries a descriptor", async () => {
    await saveWalletSource({
      source: makeSource({ id: "src_wallet" }),
      descriptor: "zpub-descriptor",
    });
    await upsertSources([makeSource({ id: "src_plain", kind: "strike" })]);

    expect(await listWalletDescriptors()).toEqual([
      {
        sourceId: "src_wallet",
        descriptor: "zpub-descriptor",
        createdAt: 100,
        scriptType: "p2wpkh",
      },
    ]);
  });

  it("reads a stored row without a script type as native segwit", async () => {
    await db.sources.put({
      id: "src_old_wallet",
      kind: "wallet",
      label: "Old wallet",
      status: "active",
      lastSyncedAt: null,
      lastError: null,
      createdAt: 100,
      updatedAt: 100,
      descriptor: "zpub-descriptor",
    });

    expect(await listWalletDescriptors()).toEqual([
      {
        sourceId: "src_old_wallet",
        descriptor: "zpub-descriptor",
        createdAt: 100,
        scriptType: "p2wpkh",
      },
    ]);
    expect(await readWalletDescriptor("src_old_wallet")).toEqual({
      sourceId: "src_old_wallet",
      descriptor: "zpub-descriptor",
      createdAt: 100,
      scriptType: "p2wpkh",
    });
  });

  it("stores and returns a legacy script type on the wallet record", async () => {
    await saveWalletSource({
      source: makeSource({ id: "src_legacy_wallet" }),
      descriptor: "xpub-descriptor",
      scriptType: "p2pkh",
    });

    expect(await readWalletDescriptor("src_legacy_wallet")).toEqual({
      sourceId: "src_legacy_wallet",
      descriptor: "xpub-descriptor",
      createdAt: 100,
      scriptType: "p2pkh",
    });
    expect(await listWalletDescriptors()).toEqual([
      {
        sourceId: "src_legacy_wallet",
        descriptor: "xpub-descriptor",
        createdAt: 100,
        scriptType: "p2pkh",
      },
    ]);
  });

  it("returns nothing when no source has a descriptor", async () => {
    await upsertSources([makeSource({ id: "src_plain", kind: "manual" })]);

    expect(await listWalletDescriptors()).toEqual([]);
  });

  it("keeps the descriptor out of the list read", async () => {
    await saveWalletSource({
      source: makeSource({ id: "src_wallet" }),
      descriptor: "zpub-descriptor",
    });

    const [row] = await listSources();

    expect(Object.hasOwn(row as object, "descriptor")).toBe(false);
  });
});

describe("removeSource and clearSources", () => {
  it("deletes a source by id", async () => {
    await upsertSources([
      makeSource({ id: "src_keep" }),
      makeSource({ id: "src_drop" }),
    ]);

    await removeSource("src_drop");

    expect((await listSources()).map((source) => source.id)).toEqual([
      "src_keep",
    ]);
  });

  it("empties the store and survives closing and reopening the database", async () => {
    await upsertSources([makeSource({ id: "src_clear" })]);

    await clearSources();
    expect(await listSources()).toEqual([]);

    db.close();
    await db.open();

    expect(await listSources()).toEqual([]);
  });
});

describe("sourceRepository", () => {
  it("implements the source repository port", async () => {
    const source = makeSource({ id: "src_port" });

    await sourceRepository.upsertSources([source]);
    expect(await sourceRepository.listSources()).toEqual([source]);

    await sourceRepository.removeSource(source.id);
    expect(await sourceRepository.listSources()).toEqual([]);
  });
});
