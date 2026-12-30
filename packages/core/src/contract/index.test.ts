import { describe, expect, it } from "vitest";
import {
  CHAIN_RELAY_FAILURE_CODES,
  type ChainRelayFailureCode,
  CSV_IMPORT_ROW_CLASS_BY_REASON,
  csvImportRowClass,
  isChainRelayFailureCode,
  PORTFOLIO_BUCKET_KINDS,
  PORTFOLIO_WARNING_KINDS,
  portfolioSourceBreakdownSchema,
  portfolioWarningSchema,
  SCAN_FAILURE_CODES,
  SCRIPT_TYPES,
  SOURCE_KINDS,
  scanFailureCodeSchema,
  walletSchema,
} from "./index";

const breakdownRow = (kind: string) => ({
  sourceId: null,
  label: null,
  kind,
  currency: "USD",
  sats: 1,
  valueMinor: 1,
  unknownBasisSats: 0,
  unknownBasisValueMinor: 0,
  unknownBasisOriginEventIds: [],
  uncountedSats: 0,
  observedSats: null,
  checkedAt: null,
});

const warning = (kind: string) => ({
  id: "warning",
  kind,
  sourceId: null,
  label: null,
  count: 1,
  sats: 1,
  checkedAt: null,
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
    expect(
      portfolioSourceBreakdownSchema.safeParse({
        ...breakdownRow("strike"),
        currency: "GBP",
      }).success,
    ).toBe(false);
  });

  it("refuses a row whose observed sats and check date are split", () => {
    const observedOnly = {
      ...breakdownRow("strike"),
      observedSats: 900_000,
    };
    const checkedOnly = { ...breakdownRow("strike"), checkedAt: 1_700_000_000 };
    const together = {
      ...breakdownRow("strike"),
      observedSats: 0,
      checkedAt: 1_700_000_000,
    };

    expect(portfolioSourceBreakdownSchema.safeParse(observedOnly).success).toBe(
      false,
    );
    expect(portfolioSourceBreakdownSchema.safeParse(checkedOnly).success).toBe(
      false,
    );
    expect(portfolioSourceBreakdownSchema.safeParse(together)).toEqual({
      success: true,
      data: together,
    });
    expect(
      portfolioSourceBreakdownSchema.safeParse(breakdownRow("strike")),
    ).toEqual({
      success: true,
      data: breakdownRow("strike"),
    });
  });

  it("declares the warnings with producers, the sync error and a short walk among them", () => {
    expect(PORTFOLIO_WARNING_KINDS).toEqual([
      "unknownBasis",
      "pendingOutflow",
      "pendingDoubleCount",
      "backupAge",
      "syncError",
      "underivedSpend",
      "walletUnlinkedOutput",
      "walletShortWalk",
      "estimatedBasisOutflow",
      "statementLag",
      "statementLagUnexplained",
      "statementLagStale",
      "statementLagUnreconciled",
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
      sats: null,
      checkedAt: null,
    };

    expect(
      portfolioWarningSchema.safeParse({
        ...syncError,
        kind: "statementLag",
        checkedAt: 1_700_000_000_000,
      }).success,
    ).toBe(true);

    expect(portfolioWarningSchema.safeParse(syncError)).toEqual({
      success: true,
      data: syncError,
    });
  });

  it("portfolioWarningSchema carries required nullable checkedAt", () => {
    const { checkedAt, ...withoutCheckedAt } = warning("statementLag");

    expect(checkedAt).toBeNull();
    expect(portfolioWarningSchema.safeParse(withoutCheckedAt).success).toBe(
      false,
    );
    expect(
      portfolioWarningSchema.safeParse(warning("statementLag")).success,
    ).toBe(true);
  });

  it("refuses a warning that omits the sats field", () => {
    const { sats, ...withoutSats } = warning("unknownBasis");

    expect(sats).toBe(1);
    expect(portfolioWarningSchema.safeParse(withoutSats).success).toBe(false);
  });
});

describe("chain failure codes", () => {
  it("takes the relay's upstream-unreachable code as a relay failure code", () => {
    const unreachable: ChainRelayFailureCode = "CHAIN_UPSTREAM_UNREACHABLE";

    expect(CHAIN_RELAY_FAILURE_CODES).toHaveLength(10);
    expect(isChainRelayFailureCode(unreachable)).toBe(true);
    expect(CHAIN_RELAY_FAILURE_CODES).toContain(unreachable);
  });

  it("parses the upstream-unreachable code as a scan failure code and still refuses one outside the list", () => {
    expect(scanFailureCodeSchema.parse("CHAIN_UPSTREAM_UNREACHABLE")).toBe(
      "CHAIN_UPSTREAM_UNREACHABLE",
    );
    expect(SCAN_FAILURE_CODES).toContain("CHAIN_UPSTREAM_UNREACHABLE");
    expect(scanFailureCodeSchema.safeParse("NOT_A_CODE").success).toBe(false);
  });
});

describe("csv import row classes", () => {
  it("classifies every reason code exactly once", () => {
    expect(CSV_IMPORT_ROW_CLASS_BY_REASON).toEqual({
      unrecognisedColumns: "notRead",
      missingAmount: "notRead",
      invalidDate: "notRead",
      invalidAmount: "notRead",
      missingTransactionId: "notRead",
      unrecognisedType: "notRead",
      unrecognisedAsset: "outOfScope",
      unrecognisedCurrency: "notRead",
    });
    expect(csvImportRowClass("unrecognisedAsset")).toBe("outOfScope");
    expect(csvImportRowClass("unrecognisedType")).toBe("notRead");
    expect(csvImportRowClass("unrecognisedCurrency")).toBe("notRead");
  });
});

describe("wallet script types", () => {
  const walletRow = (scriptType: string) => ({
    id: "src_wallet",
    createdAt: 1,
    updatedAt: 1,
    kind: "wallet",
    label: "Wallet",
    status: "active",
    lastSyncedAt: null,
    lastError: null,
    descriptor: "zpub-test",
    scriptType,
    scan: {
      status: "complete",
      utxoCount: 0,
      chains: {
        external: {
          gapLimit: 20,
          scannedAddresses: 20,
          usedAddresses: 0,
          boundaryState: "complete",
        },
        internal: {
          gapLimit: 20,
          scannedAddresses: 20,
          usedAddresses: 0,
          boundaryState: "complete",
        },
      },
    },
  });

  it("admits exactly the supported script types", () => {
    expect(SCRIPT_TYPES).toEqual(["p2wpkh", "p2sh-p2wpkh", "p2pkh", "p2tr"]);

    for (const scriptType of SCRIPT_TYPES) {
      expect(walletSchema.safeParse(walletRow(scriptType)).success).toBe(true);
    }

    expect(walletSchema.safeParse(walletRow("p2sh")).success).toBe(false);
  });
});
