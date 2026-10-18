import "fake-indexeddb/auto";
import type { Source } from "@zk-sats/core";
import { beforeEach, describe, expect, it } from "vitest";
import { db } from "./client";
import {
  clearSources,
  listSources,
  listWalletDescriptors,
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
      kind: "strike-csv",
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

describe("listWalletDescriptors", () => {
  it("returns one record per source that carries a descriptor", async () => {
    await saveWalletSource({
      source: makeSource({ id: "src_wallet" }),
      descriptor: "zpub-descriptor",
    });
    await upsertSources([makeSource({ id: "src_plain", kind: "strike-csv" })]);

    expect(await listWalletDescriptors()).toEqual([
      { sourceId: "src_wallet", descriptor: "zpub-descriptor" },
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
