import { describe, expect, it } from "vitest";
import { LEDGER_EVENT_ID_NAMESPACE, makeLedgerEventId } from "./id";

describe("makeLedgerEventId", () => {
  it("is deterministic for the same namespace and external id", () => {
    expect(makeLedgerEventId(LEDGER_EVENT_ID_NAMESPACE.strikeCsv, "abc")).toBe(
      makeLedgerEventId(LEDGER_EVENT_ID_NAMESPACE.strikeCsv, "abc"),
    );
  });

  it("is a 32 character lowercase hex string", () => {
    expect(
      makeLedgerEventId(LEDGER_EVENT_ID_NAMESPACE.strikeCsv, "abc"),
    ).toMatch(/^[0-9a-f]{32}$/);
  });

  it("pins the id of a fixture transaction to today's value", () => {
    expect(
      makeLedgerEventId(
        LEDGER_EVENT_ID_NAMESPACE.strikeCsv,
        "11111111-1111-4111-8111-111111111111",
      ),
    ).toBe("0c144a1efda84143d87082bfc4240ae9");
  });

  it("changes with the external id", () => {
    expect(
      makeLedgerEventId(LEDGER_EVENT_ID_NAMESPACE.strikeCsv, "abc"),
    ).not.toBe(makeLedgerEventId(LEDGER_EVENT_ID_NAMESPACE.strikeCsv, "abd"));
  });

  it("keeps the namespace value strike-csv", () => {
    expect(LEDGER_EVENT_ID_NAMESPACE.strikeCsv).toBe("strike-csv");
  });

  it("keeps the namespace value wallet", () => {
    expect(LEDGER_EVENT_ID_NAMESPACE.wallet).toBe("wallet");
  });

  it("keeps the namespace value wallet-spend fixed forever", () => {
    expect(LEDGER_EVENT_ID_NAMESPACE.walletSpend).toBe("wallet-spend");
    expect(
      makeLedgerEventId(LEDGER_EVENT_ID_NAMESPACE.walletSpend, "wallet_a:tx1"),
    ).toBe(
      makeLedgerEventId(LEDGER_EVENT_ID_NAMESPACE.walletSpend, "wallet_a:tx1"),
    );
    expect(
      makeLedgerEventId(LEDGER_EVENT_ID_NAMESPACE.walletSpend, "wallet_a:tx1"),
    ).not.toBe(
      makeLedgerEventId(LEDGER_EVENT_ID_NAMESPACE.walletSpend, "wallet_b:tx1"),
    );
    expect(
      makeLedgerEventId(LEDGER_EVENT_ID_NAMESPACE.walletSpend, "wallet_a:tx1"),
    ).not.toBe(
      makeLedgerEventId(LEDGER_EVENT_ID_NAMESPACE.wallet, "wallet_a:tx1"),
    );
  });

  it("pins the id of a wallet outpoint to today's value", () => {
    expect(makeLedgerEventId(LEDGER_EVENT_ID_NAMESPACE.wallet, "tx1:0")).toBe(
      "d97116f2db27afcada37f89abc2707d6",
    );
  });

  it("separates the wallet namespace from the strike csv namespace", () => {
    expect(
      makeLedgerEventId(LEDGER_EVENT_ID_NAMESPACE.wallet, "tx1:0"),
    ).not.toBe(makeLedgerEventId(LEDGER_EVENT_ID_NAMESPACE.strikeCsv, "tx1:0"));
  });
});
