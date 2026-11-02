import { describe, expect, it } from "vitest";
import {
  PORTFOLIO_BUCKET_KINDS,
  PORTFOLIO_WARNING_KINDS,
  portfolioSourceBreakdownSchema,
  portfolioWarningSchema,
  SOURCE_KINDS,
} from "./index";

const breakdownRow = (kind: string) => ({
  sourceId: null,
  label: null,
  kind,
  sats: 1,
  valueMinor: 1,
});

const warning = (kind: string) => ({
  id: "warning",
  kind,
  sourceId: null,
  label: null,
  count: 1,
});

describe("portfolio contract kinds", () => {
  it("gives each unknown bucket its own kind beside the source kinds", () => {
    expect(PORTFOLIO_BUCKET_KINDS).toEqual([
      ...SOURCE_KINDS,
      "unknownBasis",
      "unknownSource",
    ]);
    expect(PORTFOLIO_BUCKET_KINDS).not.toContain("unknown");
  });

  it("accepts each declared bucket kind and rejects the retired one", () => {
    for (const kind of PORTFOLIO_BUCKET_KINDS) {
      expect(
        portfolioSourceBreakdownSchema.safeParse(breakdownRow(kind)),
      ).toEqual({ success: true, data: breakdownRow(kind) });
    }

    expect(
      portfolioSourceBreakdownSchema.safeParse(breakdownRow("unknown")).success,
    ).toBe(false);
  });

  it("declares the warnings with producers, the sync error among them", () => {
    expect(PORTFOLIO_WARNING_KINDS).toEqual([
      "unknownBasis",
      "pendingOutflow",
      "backupAge",
      "syncError",
    ]);
  });

  it("accepts each declared warning kind", () => {
    for (const kind of PORTFOLIO_WARNING_KINDS) {
      expect(portfolioWarningSchema.safeParse(warning(kind)).success).toBe(
        true,
      );
    }

    const syncError = {
      id: "sync-error-src_strike",
      kind: "syncError",
      sourceId: "src_strike",
      label: "Strike",
      count: null,
    };

    expect(portfolioWarningSchema.safeParse(syncError)).toEqual({
      success: true,
      data: syncError,
    });
  });
});
