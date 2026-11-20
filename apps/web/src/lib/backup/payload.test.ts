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
      "deletedEvents",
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

  it("C12 — defaults the tombstone array to empty when a version-2 payload omits it", () => {
    const parsed = backupPayloadSchema.parse({
      events: [],
      deposits: [],
      sources: [],
      strikeKeys: [],
      groups: [],
      preferences: { currency: "USD", lastBackupAt: null },
    });

    expect(parsed.deletedEvents).toEqual([]);
  });

  it("C11 — keeps a tombstone's id and deletedAt as the file carries them", () => {
    const parsed = backupPayloadSchema.parse({
      events: [],
      deposits: [],
      sources: [],
      strikeKeys: [],
      deletedEvents: [{ id: "evt_deleted", deletedAt: 1_700_000_500_000 }],
      preferences: { currency: "USD", lastBackupAt: null },
    });

    expect(parsed.deletedEvents).toEqual([
      { id: "evt_deleted", deletedAt: 1_700_000_500_000 },
    ]);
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
