import { PORTFOLIO_BUCKET_KINDS, SOURCE_KINDS } from "@satbasis/core";
import { describe, expect, it } from "vitest";
import { STORED_SOURCE_KINDS, toSourceKind } from "./source-kind";

describe("stored source kinds", () => {
  it("widens through SOURCE_KINDS instead of a second list", () => {
    for (const kind of SOURCE_KINDS) {
      expect(STORED_SOURCE_KINDS).toContain(kind);
    }

    expect(STORED_SOURCE_KINDS).toContain("coinbase");
  });

  it("keeps the legacy values the read projection still accepts", () => {
    expect(STORED_SOURCE_KINDS).toContain("strike-api");
    expect(STORED_SOURCE_KINDS).toContain("strike-csv");
    expect(STORED_SOURCE_KINDS).not.toContain("coinbase-csv");
  });

  it("normalises only the legacy values", () => {
    expect(toSourceKind("strike-api")).toBe("strike");
    expect(toSourceKind("strike-csv")).toBe("strike");
    expect(toSourceKind("strike")).toBe("strike");
    expect(toSourceKind("coinbase")).toBe("coinbase");
    expect(toSourceKind("wallet")).toBe("wallet");
    expect(toSourceKind("manual")).toBe("manual");
  });

  it("puts the kind in the portfolio buckets through the same list", () => {
    expect(PORTFOLIO_BUCKET_KINDS).toContain("coinbase");
    expect(PORTFOLIO_BUCKET_KINDS).toContain("unknownBasis");
    expect(PORTFOLIO_BUCKET_KINDS).toContain("unknownSource");
    expect(PORTFOLIO_BUCKET_KINDS).not.toContain("unknown");
  });
});
