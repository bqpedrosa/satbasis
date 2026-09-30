import { beforeEach, describe, expect, it } from "vitest";
import {
  addSource,
  listSources,
  removeSource,
  resetSourcesStore,
} from "./sources-store";

describe("sources store", () => {
  beforeEach(() => {
    resetSourcesStore();
  });

  it("lists the demo sources", () => {
    const sources = listSources();

    expect(sources).toHaveLength(4);
    expect(sources.map((source) => source.id)).toContain("src_cold");
  });

  it("hands out a copy rather than its own array", () => {
    listSources().pop();

    expect(listSources()).toHaveLength(4);
  });

  it("prepends a new source and stamps it", () => {
    const source = addSource({ kind: "wallet", label: "Ledger" });

    expect(source.kind).toBe("wallet");
    expect(source.label).toBe("Ledger");
    expect(source.status).toBe("active");
    expect(source.createdAt).toBe(source.updatedAt);
    expect(listSources()[0]?.id).toBe(source.id);
  });

  it("removes a source", () => {
    removeSource("src_strike");

    expect(listSources().map((source) => source.id)).not.toContain(
      "src_strike",
    );
  });

  it("restores the demo sources on reset", () => {
    removeSource("src_strike");
    resetSourcesStore();

    expect(listSources().map((source) => source.id)).toContain("src_strike");
  });
});
