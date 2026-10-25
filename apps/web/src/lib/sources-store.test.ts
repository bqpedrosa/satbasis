import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  forgetStrikeKey,
  listSources,
  readStrikeKey,
  recordDelivery,
  saveStrikeKey,
} from "@/lib/db";
import { db } from "@/lib/db/client";
import { resetSourceStore } from "@/mocks/source-store";
import {
  addSource,
  beginWalletSource,
  DuplicateSourceLabelError,
  listSources as listStoreSources,
  removeSource,
} from "./sources-store";

beforeEach(async () => {
  await resetSourceStore();
});

describe("sources store", () => {
  it("lists the demo sources", async () => {
    const sources = await listStoreSources();

    expect(sources).toHaveLength(3);
    expect(sources.map((source) => source.id)).toContain("src_cold");
    expect(sources.map((source) => source.id)).not.toContain("src_strike_csv");
  });

  it("hands out a copy rather than its own array", async () => {
    (await listStoreSources()).pop();

    expect(await listStoreSources()).toHaveLength(3);
  });

  it("adds a new source with no sync stamp until data arrives", async () => {
    const source = await addSource({ kind: "strike", label: "Ledger" });

    expect(source.kind).toBe("strike");
    expect(source.label).toBe("Ledger");
    expect(source.status).toBe("active");
    expect(source.lastSyncedAt).toBeNull();
    expect(source.createdAt).toBe(source.updatedAt);
    expect((await listStoreSources())[0]?.id).toBe(source.id);
  });

  it("falls back to a time-based id without a random uuid", async () => {
    vi.spyOn(globalThis.crypto, "randomUUID").mockReturnValueOnce(
      undefined as unknown as ReturnType<typeof globalThis.crypto.randomUUID>,
    );

    const source = await addSource({ kind: "strike", label: "No uuid" });

    expect(source.id).toMatch(/^src_\d+_[a-z0-9]+$/);
  });

  it("stores the label trimmed", async () => {
    const source = await addSource({
      kind: "strike",
      label: "  Strike main  ",
    });

    expect(source.label).toBe("Strike main");
  });

  it("persists a wallet as syncing before its scan starts", async () => {
    const source = await beginWalletSource({
      label: "Ledger",
      descriptor: "zpub-descriptor",
    });

    expect(source.status).toBe("syncing");
    expect(source.lastSyncedAt).toBeNull();
    expect(
      (await listSources()).find((row) => row.id === source.id),
    ).toMatchObject({
      kind: "wallet",
      status: "syncing",
      lastSyncedAt: null,
    });
  });

  it("refuses a label that collides after trimming and case folding", async () => {
    await addSource({ kind: "strike", label: "Strike main" });

    await expect(
      addSource({ kind: "wallet", label: "  strike MAIN " }),
    ).rejects.toThrow(DuplicateSourceLabelError);
    await expect(
      beginWalletSource({
        label: "STRIKE MAIN",
        descriptor: "zpub-descriptor",
      }),
    ).rejects.toThrow(DuplicateSourceLabelError);

    expect(
      (await listStoreSources()).filter(
        (source) => source.label.toLowerCase() === "strike main",
      ),
    ).toHaveLength(1);
  });

  it("counts a legacy-labelled row in the collision check and names it", async () => {
    await db.sources.put({
      id: "src_legacy",
      kind: "strike-api",
      label: "Old strike",
      status: "active",
      lastSyncedAt: null,
      lastError: null,
      createdAt: 1,
      updatedAt: 1,
    });

    await expect(
      addSource({ kind: "strike", label: "old STRIKE" }),
    ).rejects.toMatchObject({ label: "Old strike" });
  });

  it("removes a source", async () => {
    await removeSource("src_strike");

    expect((await listStoreSources()).map((source) => source.id)).not.toContain(
      "src_strike",
    );
  });

  it("forgets the removed source's key without touching another source's key", async () => {
    await saveStrikeKey("src_strike", "fake-strike-key-for-strike");
    await saveStrikeKey("src_cold", "fake-strike-key-for-cold");

    await removeSource("src_strike");

    expect(await readStrikeKey("src_strike")).toBeNull();
    expect(await readStrikeKey("src_cold")).toBe("fake-strike-key-for-cold");
  });
});

describe("recordDelivery", () => {
  it("advances only lastSyncedAt and updatedAt, keeping the stored kind and descriptor", async () => {
    await db.sources.put({
      id: "src_legacy",
      kind: "strike-csv",
      label: "Old strike",
      status: "active",
      lastSyncedAt: 1_000,
      lastError: null,
      createdAt: 10,
      updatedAt: 20,
      descriptor: "zpub-preserved",
    });

    await recordDelivery("src_legacy", 2_000);

    const stored = await db.sources.get("src_legacy");

    expect(stored).toMatchObject({
      id: "src_legacy",
      kind: "strike-csv",
      label: "Old strike",
      status: "active",
      lastError: null,
      createdAt: 10,
      updatedAt: 2_000,
      lastSyncedAt: 2_000,
      descriptor: "zpub-preserved",
    });
  });

  it("never moves the stamp backwards", async () => {
    await db.sources.put({
      id: "src_strike",
      kind: "strike",
      label: "Strike",
      status: "active",
      lastSyncedAt: 5_000,
      lastError: null,
      createdAt: 10,
      updatedAt: 5_000,
    });

    await recordDelivery("src_strike", 1_000);

    expect((await db.sources.get("src_strike"))?.lastSyncedAt).toBe(5_000);
  });

  it("does nothing for a source that no longer exists", async () => {
    await expect(recordDelivery("src_missing", 1_000)).resolves.toBeUndefined();

    expect(await db.sources.toCollection().primaryKeys()).not.toContain(
      "src_missing",
    );
  });

  it("reads a stored legacy kind as strike without writing it back", async () => {
    await db.sources.put({
      id: "src_legacy",
      kind: "strike-api",
      label: "Old strike",
      status: "active",
      lastSyncedAt: null,
      lastError: null,
      createdAt: 1,
      updatedAt: 1,
    });

    expect(
      (await listSources()).find((source) => source.id === "src_legacy")?.kind,
    ).toBe("strike");
    expect((await db.sources.get("src_legacy"))?.kind).toBe("strike-api");
  });

  it("rejects a stored kind it does not know", async () => {
    await db.sources.put({
      id: "src_broken",
      kind: "carrier-pigeon",
      label: "Broken",
      status: "active",
      lastSyncedAt: null,
      lastError: null,
      createdAt: 1,
      updatedAt: 1,
    } as never);

    await expect(listSources()).rejects.toThrow();
  });

  it("keeps forgetting a key separate from the source", async () => {
    await saveStrikeKey("src_strike", "fake-strike-key-for-strike");

    await forgetStrikeKey("src_strike");

    expect((await listStoreSources()).map((source) => source.id)).toContain(
      "src_strike",
    );
  });
});
