import { describe, expect, it } from "vitest";
import { QUERY_KEYS } from "./query-keys";

describe("query keys", () => {
  it("exposes a stable health key", () => {
    expect(QUERY_KEYS.health.all).toEqual(["health"]);
  });

  it("groups price queries under a shared prefix", () => {
    expect(QUERY_KEYS.price.all).toEqual(["price", "BTC"]);
  });

  it("keys the price series by the currency pair", () => {
    expect(QUERY_KEYS.price.series("USD")).toEqual(["price", "BTC", "USD"]);
    expect(QUERY_KEYS.price.series("EUR")).not.toEqual(
      QUERY_KEYS.price.series("USD"),
    );
  });

  it("groups statement reads under a shared prefix keyed by account", () => {
    expect(QUERY_KEYS.statements.all).toEqual(["statements"]);
    expect(QUERY_KEYS.statements.forSource("src_strike")).toEqual([
      "statements",
      "src_strike",
    ]);
    expect(QUERY_KEYS.statements.forSource("src_a")).not.toEqual(
      QUERY_KEYS.statements.forSource("src_b"),
    );
  });
});
