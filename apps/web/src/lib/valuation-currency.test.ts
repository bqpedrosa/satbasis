import "fake-indexeddb/auto";
import { beforeEach, describe, expect, it } from "vitest";
import { resetPreferences, setCurrency } from "@/lib";
import { makeLedgerEvent } from "@/mocks";
import { clear, upsertEvents } from "./db";
import { db } from "./db/client";
import { readValuationCurrency } from "./valuation-currency";

beforeEach(async () => {
  await db.open();
  await clear();
  resetPreferences();
});

describe("readValuationCurrency", () => {
  it("answers the stored preference for an empty log", async () => {
    setCurrency("EUR");

    expect(await readValuationCurrency()).toBe("EUR");
  });

  it("answers the currency the stored log records", async () => {
    setCurrency("USD");
    await upsertEvents([
      makeLedgerEvent({ id: "evt_eur", settlementCurrency: "EUR" }),
    ]);

    expect(await readValuationCurrency()).toBe("EUR");
  });

  it("answers the preference when the stored log carries two currencies", async () => {
    setCurrency("EUR");
    await upsertEvents([
      makeLedgerEvent({ id: "evt_eur", settlementCurrency: "EUR" }),
      makeLedgerEvent({ id: "evt_usd", settlementCurrency: "USD" }),
    ]);

    expect(await readValuationCurrency()).toBe("EUR");
  });
});
