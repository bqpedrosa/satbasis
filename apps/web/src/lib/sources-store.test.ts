import { beforeEach, describe, expect, it } from "vitest";
import { readStrikeKey, saveStrikeKey } from "@/lib/db";
import { resetSourceStore } from "@/mocks/source-store";
import { addSource, listSources, removeSource } from "./sources-store";

beforeEach(async () => {
  await resetSourceStore();
});

describe("sources store", () => {
  it("lists the demo sources", async () => {
    const sources = await listSources();

    expect(sources).toHaveLength(4);
    expect(sources.map((source) => source.id)).toContain("src_cold");
  });

  it("hands out a copy rather than its own array", async () => {
    (await listSources()).pop();

    expect(await listSources()).toHaveLength(4);
  });

  it("adds a new source and stamps it", async () => {
    const source = await addSource({ kind: "wallet", label: "Ledger" });

    expect(source.kind).toBe("wallet");
    expect(source.label).toBe("Ledger");
    expect(source.status).toBe("active");
    expect(source.createdAt).toBe(source.updatedAt);
    expect((await listSources())[0]?.id).toBe(source.id);
  });

  it("removes a source", async () => {
    await removeSource("src_strike");

    expect((await listSources()).map((source) => source.id)).not.toContain(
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
