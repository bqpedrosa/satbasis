import { makeDemoLedgerEvents } from "@satbasis/core/fixtures";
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
      "statements",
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

  it("C4 — carries tombstone provenance field for field", () => {
    const tombstones = [
      {
        id: "evt_deleted",
        deletedAt: 1_700_000_500_000,
        occurredAt: 1_700_000_000_000,
        type: "acquisition" as const,
        sats: 150_000,
        sourceLabel: "Strike",
        description: "Weekly buy",
      },
      {
        id: "evt_deleted_null",
        deletedAt: 1_700_000_600_000,
        occurredAt: 1_700_000_100_000,
        type: "disposal" as const,
        sats: 0,
        sourceLabel: null,
        description: null,
      },
    ];
    const parsed = backupPayloadSchema.parse({
      events: [],
      deposits: [],
      sources: [],
      strikeKeys: [],
      deletedEvents: tombstones,
      preferences: { currency: "USD", lastBackupAt: null },
    });

    expect(parsed.deletedEvents).toEqual(tombstones);
  });

  it("C4 — refuses malformed tombstone provenance", () => {
    const refused = [
      { occurredAt: "yesterday" },
      { type: "transfer" },
      { sats: -1 },
      { sourceLabel: 7 },
      { description: 7 },
    ];

    for (const field of refused) {
      const parsed = backupPayloadSchema.safeParse({
        events: [],
        deposits: [],
        sources: [],
        strikeKeys: [],
        deletedEvents: [
          {
            id: "evt_deleted",
            deletedAt: 1_700_000_500_000,
            occurredAt: 1_700_000_000_000,
            type: "acquisition",
            sats: 150_000,
            sourceLabel: "Strike",
            description: "Weekly buy",
            ...field,
          },
        ],
        preferences: { currency: "USD", lastBackupAt: null },
      });

      expect(parsed.success).toBe(false);
    }
  });

  it("C12 — keeps a statement record's every field as the file carries them", () => {
    const record = {
      sourceId: "src_strike",
      fileName: "strike-2025-09.csv",
      format: "strike" as const,
      importedAt: 1_760_000_000_000,
      period: { from: 1_757_000_000_000, to: 1_759_000_000_000 },
      unrecognisedRows: [
        { line: 4, raw: "bad,row", reason: "invalidAmount" as const },
        { line: 9, raw: "dogecoin,row", reason: "unrecognisedAsset" as const },
      ],
    };

    const parsed = backupPayloadSchema.parse({
      events: [],
      deposits: [],
      sources: [],
      strikeKeys: [],
      statements: [record],
      preferences: { currency: "USD", lastBackupAt: null },
    });

    expect(parsed.statements).toEqual([record]);
  });

  it("C12 — defaults the statement array to empty when a version-3 payload omits it", () => {
    const parsed = backupPayloadSchema.parse({
      events: [],
      deposits: [],
      sources: [],
      strikeKeys: [],
      groups: [],
      deletedEvents: [],
      preferences: { currency: "USD", lastBackupAt: null },
    });

    expect(parsed.statements).toEqual([]);
  });

  it("rejects a pairing status the enum does not name", () => {
    const events = makeDemoLedgerEvents().map((event) =>
      event.id === "evt_transfer_out_unpaired"
        ? { ...event, pairingStatus: "lost" }
        : event,
    );

    const parsed = backupPayloadSchema.safeParse({
      events,
      deposits: [],
      sources: [],
      strikeKeys: [],
      preferences: { currency: "USD", lastBackupAt: null },
    });

    expect(parsed.success).toBe(false);
  });

  it("rejects a statement record whose format is not one the record admits", () => {
    const parsed = backupPayloadSchema.safeParse({
      events: [],
      deposits: [],
      sources: [],
      strikeKeys: [],
      statements: [
        {
          sourceId: "src_strike",
          fileName: "statement.csv",
          format: "csv",
          importedAt: 1,
          period: null,
          unrecognisedRows: [],
        },
      ],
      preferences: { currency: "USD", lastBackupAt: null },
    });

    expect(parsed.success).toBe(false);
  });

  it("refuses a pairing status the contract does not name", () => {
    const parsed = backupPayloadSchema.safeParse({
      events: [
        {
          id: "evt_out",
          type: "selfTransferOut",
          occurredAt: 1,
          updatedAt: 1,
          settlementCurrency: "USD",
          sats: 1_000,
          feeSats: null,
          description: null,
          note: null,
          sourceId: null,
          sourceLabel: null,
          counterparty: null,
          externalId: null,
          txid: null,
          pairingStatus: "searched",
          pairedEventId: null,
        },
      ],
      deposits: [],
      sources: [],
      strikeKeys: [],
      groups: [],
      deletedEvents: [],
      statements: [],
      preferences: { currency: "USD", lastBackupAt: null },
    });

    expect(parsed.success).toBe(false);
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

  it("carries a taproot wallet's script type and refuses an unknown one", () => {
    const base = {
      events: [],
      deposits: [],
      strikeKeys: [],
      preferences: { currency: "USD", lastBackupAt: null },
    };
    const source = (extra: Record<string, unknown> = {}) => ({
      id: "src_wallet",
      createdAt: 1,
      updatedAt: 1,
      kind: "wallet",
      label: "Ledger",
      status: "active",
      lastSyncedAt: null,
      lastError: null,
      descriptor: "xpub-legacy",
      ...extra,
    });
    const legacy = backupPayloadSchema.parse({
      ...base,
      sources: [source({ scriptType: "p2pkh" })],
    });
    const taproot = backupPayloadSchema.parse({
      ...base,
      sources: [source({ scriptType: "p2tr" })],
    });
    const old = backupPayloadSchema.parse({
      ...base,
      sources: [source()],
    });

    expect(legacy.sources[0]).toMatchObject({ scriptType: "p2pkh" });
    expect(taproot.sources[0]).toMatchObject({ scriptType: "p2tr" });
    expect(old.sources[0]).not.toHaveProperty("scriptType");
    expect(
      backupPayloadSchema.safeParse({
        ...base,
        sources: [source({ scriptType: "p2sh" })],
      }).success,
    ).toBe(false);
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
