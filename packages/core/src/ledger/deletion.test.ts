import { describe, expect, it } from "vitest";
import { deletedEventSchema } from "./deletion";

describe("deletedEventSchema", () => {
  it("accepts the removed event's id and the deletion's clock", () => {
    expect(
      deletedEventSchema.parse({
        id: "evt_gone",
        deletedAt: 1_700_000_900_000,
      }),
    ).toEqual({ id: "evt_gone", deletedAt: 1_700_000_900_000 });
  });

  it("keeps no field beyond the id and its deletedAt", () => {
    const parsed = deletedEventSchema.parse({
      id: "evt_gone",
      deletedAt: 1,
      occurredAt: 2,
    });

    expect(Object.keys(parsed).sort()).toEqual(["deletedAt", "id"]);
    expect(parsed).not.toHaveProperty("occurredAt");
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
});
