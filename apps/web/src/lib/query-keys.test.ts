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
});
