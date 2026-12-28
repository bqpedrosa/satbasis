import "fake-indexeddb/auto";
import type { Source } from "@satbasis/core";
import { beforeEach, describe, expect, it } from "vitest";
import { db } from "./client";
import {
  clearStrikeKeys,
  forgetStrikeKey,
  listSources,
  listStrikeKeySourceIds,
  readStrikeKey,
  saveStrikeKey,
  strikeKeyRepository,
  upsertSources,
} from "./index";

const makeSource = (overrides: Partial<Source> = {}): Source => ({
  id: "src_strike",
  createdAt: 100,
  updatedAt: 100,
  kind: "strike",
  label: "Strike",
  status: "active",
  lastSyncedAt: 100,
  lastError: null,
  ...overrides,
});

const KEY_A = "fake-strike-key-for-source-a";
const KEY_B = "fake-strike-key-for-source-b";

beforeEach(async () => {
  await db.open();
  await clearStrikeKeys();
  await upsertSources([makeSource()]);
});

describe("strike key storage", () => {
  it("round-trips a stored key across closing and reopening the database", async () => {
    await saveStrikeKey("src_strike", KEY_A);

    expect(await readStrikeKey("src_strike")).toBe(KEY_A);

    db.close();
    await db.open();

    expect(await readStrikeKey("src_strike")).toBe(KEY_A);
  });

  it("reads null for a source that never opted in", async () => {
    expect(await readStrikeKey("src_never")).toBeNull();
  });

  it("reads null once the key is forgotten", async () => {
    await saveStrikeKey("src_strike", KEY_A);

    await forgetStrikeKey("src_strike");

    expect(await readStrikeKey("src_strike")).toBeNull();
  });

  it("never returns a key stored for another source", async () => {
    await saveStrikeKey("src_a", KEY_A);
    await saveStrikeKey("src_b", KEY_B);

    expect(await readStrikeKey("src_a")).toBe(KEY_A);
    expect(await readStrikeKey("src_b")).toBe(KEY_B);
    expect(await readStrikeKey("src_c")).toBeNull();
  });

  it("overwrites the key for the same source", async () => {
    await saveStrikeKey("src_strike", KEY_A);

    await saveStrikeKey("src_strike", KEY_B);

    expect(await readStrikeKey("src_strike")).toBe(KEY_B);
  });
});

describe("strike key read path", () => {
  it("keeps the key out of the source list read", async () => {
    await saveStrikeKey("src_strike", KEY_A);

    const [row] = await listSources();

    expect(Object.hasOwn(row as object, "key")).toBe(false);
    expect(JSON.stringify(await listSources())).not.toContain(KEY_A);
  });

  it("leaves the source list unchanged when a key is added or removed", async () => {
    const before = await listSources();

    await saveStrikeKey("src_strike", KEY_A);
    expect(await listSources()).toEqual(before);

    await forgetStrikeKey("src_strike");
    expect(await listSources()).toEqual(before);
  });

  it("forgets the key without removing the source", async () => {
    await saveStrikeKey("src_strike", KEY_A);

    await forgetStrikeKey("src_strike");

    expect((await listSources()).map((source) => source.id)).toContain(
      "src_strike",
    );
  });
});

describe("listStrikeKeySourceIds", () => {
  it("reports the source ids that hold a key and no key value", async () => {
    await saveStrikeKey("src_a", KEY_A);
    await saveStrikeKey("src_b", KEY_B);

    const ids = await listStrikeKeySourceIds();

    expect([...ids].sort()).toEqual(["src_a", "src_b"]);
    expect(JSON.stringify(ids)).not.toContain(KEY_A);
    expect(JSON.stringify(ids)).not.toContain(KEY_B);
  });

  it("stops reporting a source once its key is forgotten", async () => {
    await saveStrikeKey("src_a", KEY_A);
    await saveStrikeKey("src_b", KEY_B);

    await forgetStrikeKey("src_a");

    expect(await listStrikeKeySourceIds()).toEqual(["src_b"]);
  });

  it("reports every stored source id even when it has no source row", async () => {
    await saveStrikeKey("src_orphan", KEY_A);

    expect(await listStrikeKeySourceIds()).toContain("src_orphan");
  });
});

describe("clearStrikeKeys", () => {
  it("empties every key and the deletion survives a reopen", async () => {
    await saveStrikeKey("src_a", KEY_A);
    await saveStrikeKey("src_b", KEY_B);

    await clearStrikeKeys();

    expect(await readStrikeKey("src_a")).toBeNull();
    expect(await readStrikeKey("src_b")).toBeNull();

    db.close();
    await db.open();

    expect(await readStrikeKey("src_a")).toBeNull();
    expect(await readStrikeKey("src_b")).toBeNull();
  });
});

describe("strikeKeyRepository", () => {
  it("implements the strike key repository port", async () => {
    await strikeKeyRepository.saveStrikeKey("src_strike", KEY_A);
    expect(await strikeKeyRepository.readStrikeKey("src_strike")).toBe(KEY_A);

    expect(await strikeKeyRepository.listStrikeKeySourceIds()).toEqual([
      "src_strike",
    ]);

    await strikeKeyRepository.forgetStrikeKey("src_strike");
    expect(await strikeKeyRepository.readStrikeKey("src_strike")).toBeNull();

    await strikeKeyRepository.saveStrikeKey("src_strike", KEY_A);
    await strikeKeyRepository.clear();
    expect(await strikeKeyRepository.readStrikeKey("src_strike")).toBeNull();
  });
});
