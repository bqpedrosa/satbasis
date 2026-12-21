import { describe, expect, it } from "vitest";
import { deletedEventSchema } from "./deletion";

describe("deletedEventSchema", () => {
  it("accepts a tombstone carrying provenance beside its id and deletion clock", () => {
    const tombstone = {
      id: "evt_gone",
      deletedAt: 1_700_000_900_000,
      occurredAt: 1_700_000_000_000,
      type: "acquisition",
      sats: 150_000,
      sourceLabel: "Strike",
      description: "Weekly buy",
    };

    expect(deletedEventSchema.parse(tombstone)).toEqual(tombstone);
  });

  it("accepts a legacy tombstone with no provenance and keeps it absent", () => {
    const parsed = deletedEventSchema.parse({
      id: "evt_gone",
      deletedAt: 1,
    });

    expect(parsed).toEqual({ id: "evt_gone", deletedAt: 1 });
    expect(Object.keys(parsed).sort()).toEqual(["deletedAt", "id"]);
  });

  it("accepts null sourceLabel and description without inventing values", () => {
    const parsed = deletedEventSchema.parse({
      id: "evt_gone",
      deletedAt: 1,
      occurredAt: 2,
      type: "disposal",
      sats: 0,
      sourceLabel: null,
      description: null,
    });

    expect(parsed.sourceLabel).toBeNull();
    expect(parsed.description).toBeNull();
  });

  it("refuses an empty id, a missing clock and a clock that is not a whole millisecond", () => {
    const refused = [
      { id: "", deletedAt: 1 },
      { id: "evt_gone" },
      { id: "evt_gone", deletedAt: 1.5 },
      { id: "evt_gone", deletedAt: "1" },
    ];

    for (const row of refused) {
      expect(deletedEventSchema.safeParse(row).success).toBe(false);
    }
  });

  it("refuses malformed provenance values", () => {
    const base = {
      id: "evt_gone",
      deletedAt: 1,
      occurredAt: 2,
      type: "acquisition",
      sats: 100,
      sourceLabel: "Strike",
      description: "Buy",
    };
    const refused = [
      { ...base, occurredAt: 2.5 },
      { ...base, occurredAt: "2" },
      { ...base, type: "transfer" },
      { ...base, type: 3 },
      { ...base, sats: -1 },
      { ...base, sats: 1.5 },
      { ...base, sats: "100" },
      { ...base, sourceLabel: 7 },
      { ...base, description: 7 },
    ];

    for (const row of refused) {
      expect(deletedEventSchema.safeParse(row).success).toBe(false);
    }
  });
});
