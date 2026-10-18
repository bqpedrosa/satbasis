import type { Source } from "@zk-sats/core";
import { makeDemoSources } from "@zk-sats/core/fixtures";
import { beforeEach, describe, expect, it } from "vitest";
import { ledgerRepository, sourceRepository } from "@/lib/db";
import { seedDemoFixtures } from "./seed";

const DEMO_EVENT_COUNT = 30;
const DEMO_SOURCE_COUNT = 3;

const sortedById = (sources: readonly Source[]): Source[] =>
  [...sources].sort((left, right) => left.id.localeCompare(right.id));

beforeEach(async () => {
  window.localStorage.clear();
  await ledgerRepository.clear();
  await sourceRepository.clear();
});

describe("seedDemoFixtures", () => {
  it("seeds the core fixtures into a fresh store in demo mode", async () => {
    await seedDemoFixtures({ demo: true });

    expect(await ledgerRepository.listEvents()).toHaveLength(DEMO_EVENT_COUNT);
    expect(await sourceRepository.listSources()).toHaveLength(
      DEMO_SOURCE_COUNT,
    );
  });

  it("seeds the core source fixtures rather than a web-local copy", async () => {
    await seedDemoFixtures({ demo: true });

    expect(sortedById(await sourceRepository.listSources())).toEqual(
      sortedById(makeDemoSources()),
    );
  });

  it("leaves the stores empty outside demo mode", async () => {
    await seedDemoFixtures({ demo: false });

    expect(await ledgerRepository.listEvents()).toEqual([]);
    expect(await sourceRepository.listSources()).toEqual([]);
  });

  it("does not reseed a store that has already been initialized, so a deletion survives", async () => {
    await seedDemoFixtures({ demo: true });
    await ledgerRepository.clear();
    await sourceRepository.clear();

    await seedDemoFixtures({ demo: true });

    expect(await ledgerRepository.listEvents()).toEqual([]);
    expect(await sourceRepository.listSources()).toEqual([]);
  });
});
