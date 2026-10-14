import { beforeEach, describe, expect, it } from "vitest";
import { ledgerRepository } from "@/lib/db";
import { seedLedgerFixtures } from "./seed";

const DEMO_EVENT_COUNT = 30;

beforeEach(async () => {
  window.localStorage.clear();
  await ledgerRepository.clear();
});

describe("seedLedgerFixtures", () => {
  it("seeds the core fixtures into a fresh store in demo mode", async () => {
    await seedLedgerFixtures({ demo: true });

    expect(await ledgerRepository.listEvents()).toHaveLength(DEMO_EVENT_COUNT);
  });

  it("leaves the store empty outside demo mode", async () => {
    await seedLedgerFixtures({ demo: false });

    expect(await ledgerRepository.listEvents()).toEqual([]);
  });

  it("does not reseed a store that has already been initialized, so a deletion survives", async () => {
    await seedLedgerFixtures({ demo: true });
    await ledgerRepository.clear();

    await seedLedgerFixtures({ demo: true });

    expect(await ledgerRepository.listEvents()).toEqual([]);
  });
});
