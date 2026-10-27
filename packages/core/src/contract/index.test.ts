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

  it("declares the warnings with producers and no sync error", () => {
    expect(PORTFOLIO_WARNING_KINDS).toEqual([
      "unknownBasis",
      "pendingOutflow",
      "backupAge",
    ]);
    expect(PORTFOLIO_WARNING_KINDS).not.toContain("syncError");
  });

  it("accepts each declared warning kind and rejects the retired one", () => {
    for (const kind of PORTFOLIO_WARNING_KINDS) {
      expect(portfolioWarningSchema.safeParse(warning(kind)).success).toBe(
        true,
      );
    }

    expect(portfolioWarningSchema.safeParse(warning("syncError")).success).toBe(
      false,
    );
  });
});
