import { describe, expect, it } from "vitest";
import { backupPayloadSchema } from "./payload";

describe("backupPayloadSchema", () => {
  it("declares only the backed-up members, with no price member", () => {
    expect(Object.keys(backupPayloadSchema.shape)).toEqual([
      "events",
      "deposits",
      "sources",
      "strikeKeys",
      "groups",
      "preferences",
    ]);
  });

  it("defaults the group array to empty when a version-1 payload omits it", () => {
    const parsed = backupPayloadSchema.parse({
      events: [],
      deposits: [],
      sources: [],
      strikeKeys: [],
      preferences: { currency: "USD", lastBackupAt: null },
    });

    expect(parsed.groups).toEqual([]);
  });

  it("rejects a group with no members", () => {
    const parsed = backupPayloadSchema.safeParse({
      events: [],
      deposits: [],
      sources: [],
      strikeKeys: [],
      groups: [
        {
          id: "grp_1",
          createdAt: 1,
          updatedAt: 1,
          outflowEventIds: [],
          inflowEventIds: ["evt_in"],
        },
      ],
      preferences: { currency: "USD", lastBackupAt: null },
    });

    expect(parsed.success).toBe(false);
  });

  it("rejects a source whose descriptor is not a string", () => {
    const result = backupPayloadSchema.safeParse({
      events: [],
      deposits: [],
      sources: [
        {
          id: "src_wallet",
          createdAt: 1,
          updatedAt: 1,
          kind: "wallet",
          label: "Ledger",
          status: "active",
          lastSyncedAt: null,
          lastError: null,
          descriptor: 7,
        },
      ],
      strikeKeys: [],
      preferences: { currency: "USD", lastBackupAt: null },
    });

    expect(result.success).toBe(false);
  });
});
