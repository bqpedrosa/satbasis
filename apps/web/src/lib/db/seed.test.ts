import type { Source } from "@satbasis/core";
import {
  makeDemoLedgerEvents,
  makeDemoSource,
  makeDemoSources,
} from "@satbasis/core/fixtures";
import { beforeEach, describe, expect, it } from "vitest";
import { ledgerRepository, sourceRepository } from "@/lib/db";
import { DEMO_SEEDED_KEY } from "./database-names";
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

  it("seeds despite a legacy shared seeded flag", async () => {
    window.localStorage.setItem("zk-sats.demo-seeded", "1");

    await seedDemoFixtures({ demo: true });

    expect(await ledgerRepository.listEvents()).toHaveLength(DEMO_EVENT_COUNT);
    expect(await sourceRepository.listSources()).toHaveLength(
      DEMO_SOURCE_COUNT,
    );
    expect(window.localStorage.getItem(DEMO_SEEDED_KEY)).not.toBeNull();
  });

  it("skips seeding when the demo-scoped flag is already set", async () => {
    window.localStorage.setItem(DEMO_SEEDED_KEY, "1");

    await seedDemoFixtures({ demo: true });

    expect(await ledgerRepository.listEvents()).toEqual([]);
    expect(await sourceRepository.listSources()).toEqual([]);
  });

  it("writes nothing when both stores are already non-empty", async () => {
    const [demoEvent] = makeDemoLedgerEvents();
    await ledgerRepository.upsertEvents([
      { ...demoEvent, id: "evt_custom_only" },
    ]);
    await sourceRepository.upsertSources([
      makeDemoSource({ id: "src_custom_only", label: "Custom only" }),
    ]);

    await seedDemoFixtures({ demo: true });

    expect(
      (await ledgerRepository.listEvents()).map((event) => event.id),
    ).toEqual(["evt_custom_only"]);
    expect(
      (await sourceRepository.listSources()).map((source) => source.id),
    ).toEqual(["src_custom_only"]);
  });

  it("seeds both fixture sets when exactly one store is non-empty", async () => {
    await sourceRepository.upsertSources([
      makeDemoSource({ id: "src_custom_only", label: "Custom only" }),
    ]);

    await seedDemoFixtures({ demo: true });

    expect(await ledgerRepository.listEvents()).toHaveLength(DEMO_EVENT_COUNT);
    expect(await sourceRepository.listSources()).toHaveLength(
      DEMO_SOURCE_COUNT + 1,
    );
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
