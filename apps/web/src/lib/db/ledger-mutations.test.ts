import {
  computeLots,
  FIFO_LOT_STRATEGY,
  LEDGER_EVENT_ID_NAMESPACE,
  type LedgerEvent,
  makeLedgerEventId,
  mergeImportedEvents,
  resolveGroups,
  type SelfTransferOutEvent,
} from "@satbasis/core";
import {
  makeDemoLedgerEvents,
  makeDemoSources,
  makeShortfallMovement,
} from "@satbasis/core/fixtures";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createBackup, decryptBackup, restoreBackup } from "@/lib/backup";
import {
  groupMovement,
  pendingOutflowEvent,
  transferAt,
} from "../../test/ledger-helpers";
import { storedRow } from "../../test/stored-event";
import {
  BLOCK_HEIGHT,
  BLOCK_TIME,
  makeUtxo,
  OLD_NOW,
  seedWallet,
  VALUE_SATS,
} from "../../test/wallet-fixtures";
import { db } from "./client";
import {
  classifyStoredLedgerEvent,
  clear,
  clearChainState,
  clearSources,
  countEvents,
  declareDisposalStoredLedgerEvent,
  deleteStoredLedgerEvent,
  ledgerRepository,
  listDeletedEvents,
  listEvents,
  listGroups,
  listSources,
  listStrikeKeySourceIds,
  listUtxos,
  pairStoredLedgerEvents,
  readStrikeKey,
  reassignStoredLedgerEvent,
  recordWalletReceipts,
  restoreStoredLedgerEvent,
  saveStrikeKey,
  setStoredLedgerEventText,
  unpairStoredLedgerEvents,
  upsertEvents,
  upsertSources,
} from "./index";

const PASSPHRASE = "test-passphrase";

const heldSats = (lots: readonly { satsRemaining: number }[]): number =>
  lots.reduce((total, lot) => total + lot.satsRemaining, 0);

const storedSourceIds = async (): Promise<Set<string>> =>
  new Set((await listSources()).map((source) => source.id));

const idsOf = (events: readonly LedgerEvent[] | null): string[] =>
  [...(events ?? [])].map((event) => event.id).sort();

beforeEach(async () => {
  await clear();
  await upsertEvents(makeDemoLedgerEvents());
});

describe("pairStoredLedgerEvents", () => {
  it("links both unpaired transfers and persists the reciprocal pair", async () => {
    const result = await pairStoredLedgerEvents(
      "evt_transfer_out_unpaired",
      "evt_transfer_in_unpaired",
    );

    expect(idsOf(result)).toEqual([
      "evt_transfer_in_unpaired",
      "evt_transfer_out_unpaired",
    ]);

    const events = await listEvents();

    expect(transferAt(events, "evt_transfer_out_unpaired")?.pairedEventId).toBe(
      "evt_transfer_in_unpaired",
    );
    expect(transferAt(events, "evt_transfer_out_unpaired")?.pairingStatus).toBe(
      "paired",
    );
    expect(transferAt(events, "evt_transfer_in_unpaired")?.pairedEventId).toBe(
      "evt_transfer_out_unpaired",
    );
    expect(transferAt(events, "evt_transfer_in_unpaired")?.pairingStatus).toBe(
      "paired",
    );
  });

  it("returns null when either event is missing", async () => {
    expect(
      await pairStoredLedgerEvents("evt_missing", "evt_transfer_in_unpaired"),
    ).toBeNull();
    expect(
      await pairStoredLedgerEvents("evt_transfer_out_unpaired", "evt_missing"),
    ).toBeNull();
  });

  it("keeps an existing pair when the target is already paired", async () => {
    await pairStoredLedgerEvents(
      "evt_transfer_out_paired",
      "evt_transfer_in_unpaired",
    );

    const events = await listEvents();

    expect(transferAt(events, "evt_transfer_out_paired")?.pairedEventId).toBe(
      "evt_transfer_in_paired",
    );
    expect(
      transferAt(events, "evt_transfer_in_unpaired")?.pairedEventId,
    ).toBeNull();
  });

  it("keeps an existing pair when the counterpart is already paired", async () => {
    await pairStoredLedgerEvents(
      "evt_transfer_out_unpaired",
      "evt_transfer_in_paired",
    );

    const events = await listEvents();

    expect(
      transferAt(events, "evt_transfer_out_unpaired")?.pairedEventId,
    ).toBeNull();
    expect(transferAt(events, "evt_transfer_in_paired")?.pairedEventId).toBe(
      "evt_transfer_out_paired",
    );
  });
});

describe("unpairStoredLedgerEvents", () => {
  it("clears both sides of a stored pair", async () => {
    const result = await unpairStoredLedgerEvents("evt_transfer_out_paired");

    expect(idsOf(result)).toEqual([
      "evt_transfer_in_paired",
      "evt_transfer_out_paired",
    ]);

    const events = await listEvents();

    expect(
      transferAt(events, "evt_transfer_out_paired")?.pairedEventId,
    ).toBeNull();
    expect(transferAt(events, "evt_transfer_out_paired")?.pairingStatus).toBe(
      "dismissed",
    );
    expect(
      transferAt(events, "evt_transfer_in_paired")?.pairedEventId,
    ).toBeNull();
    expect(transferAt(events, "evt_transfer_in_paired")?.pairingStatus).toBe(
      "dismissed",
    );
  });

  it("clears both sides when the target is the incoming transfer", async () => {
    const result = await unpairStoredLedgerEvents("evt_transfer_in_paired");

    expect(idsOf(result)).toEqual([
      "evt_transfer_in_paired",
      "evt_transfer_out_paired",
    ]);

    const events = await listEvents();

    expect(
      transferAt(events, "evt_transfer_in_paired")?.pairedEventId,
    ).toBeNull();
    expect(
      transferAt(events, "evt_transfer_out_paired")?.pairedEventId,
    ).toBeNull();
  });

  it("returns null when the event is missing", async () => {
    expect(await unpairStoredLedgerEvents("evt_missing")).toBeNull();
  });

  it("returns only the target when it is not a transfer", async () => {
    const result = await unpairStoredLedgerEvents("evt_receipt_unknown");

    expect(idsOf(result)).toEqual(["evt_receipt_unknown"]);
  });
});

describe("declareDisposalStoredLedgerEvent", () => {
  it("writes a declaration to Dexie and a later read returns it", async () => {
    await upsertEvents([pendingOutflowEvent(await listEvents())]);

    const result = await declareDisposalStoredLedgerEvent(
      "evt_transfer_out_pending",
    );

    expect(idsOf(result)).toEqual(["evt_transfer_out_pending"]);

    const events = await listEvents();

    expect(transferAt(events, "evt_transfer_out_pending")?.pairingStatus).toBe(
      "disposed",
    );
    expect(
      transferAt(events, "evt_transfer_out_pending")?.pairedEventId,
    ).toBeNull();
  });

  it("returns null when the event is missing", async () => {
    expect(await declareDisposalStoredLedgerEvent("evt_missing")).toBeNull();
  });
});

describe("classifyStoredLedgerEvent", () => {
  it("promotes the receipt and persists the user basis", async () => {
    const updated = await classifyStoredLedgerEvent(
      "evt_receipt_unknown",
      "mining",
      12_345,
    );

    expect(updated?.type).toBe("acquisition");

    const event = (await listEvents()).find(
      (candidate) => candidate.id === "evt_receipt_unknown",
    );

    expect(event?.type).toBe("acquisition");
    expect(event?.type === "acquisition" && event.classification).toBe(
      "mining",
    );
    expect(event?.type === "acquisition" && event.basisProvenance).toBe("user");
    expect(event?.type === "acquisition" && event.amountMinor).toBe(12_345);
  });

  it("returns null when the event is missing", async () => {
    expect(
      await classifyStoredLedgerEvent("evt_missing", "mining", 1),
    ).toBeNull();
  });
});

describe("deleteStoredLedgerEvent", () => {
  it("removes exactly the named event and leaves its counterpart as it was", async () => {
    const before = transferAt(await listEvents(), "evt_transfer_out_paired");

    expect(
      await deleteStoredLedgerEvent("evt_transfer_in_paired"),
    ).toMatchObject({
      id: "evt_transfer_in_paired",
    });

    const events = await listEvents();

    expect(events.some((event) => event.id === "evt_transfer_in_paired")).toBe(
      false,
    );
    expect(transferAt(events, "evt_transfer_out_paired")).toEqual(before);
    expect(
      computeLots(events, FIFO_LOT_STRATEGY, []).brokenPairEventIds,
    ).toContain("evt_transfer_out_paired");
  });

  it("returns false and writes nothing when the id is not stored", async () => {
    const before = await listEvents();

    expect(await deleteStoredLedgerEvent("evt_missing")).toBeNull();
    expect(await listEvents()).toEqual(before);
  });

  it("writes no source and no stored key", async () => {
    await upsertSources(makeDemoSources());
    await saveStrikeKey("src_strike", "fake-strike-key-for-tests");

    const sourcesBefore = await listSources();
    const keyIdsBefore = await listStrikeKeySourceIds();

    await deleteStoredLedgerEvent("evt_buy_1");

    expect(await listSources()).toEqual(sourcesBefore);
    expect(await listStrikeKeySourceIds()).toEqual(keyIdsBefore);
    expect(await readStrikeKey("src_strike")).toBe("fake-strike-key-for-tests");
  });

  it("keeps the event gone after the database is closed and reopened", async () => {
    expect(await deleteStoredLedgerEvent("evt_buy_1")).toMatchObject({
      id: "evt_buy_1",
    });

    db.close();
    await db.open();

    const events = await listEvents();

    expect(events.some((event) => event.id === "evt_buy_1")).toBe(false);
    expect(events.some((event) => event.id === "evt_buy_2")).toBe(true);
  });

  it("leaves the group row and the surviving members when a member is deleted", async () => {
    const movement = makeShortfallMovement();
    const { events, group } = groupMovement(movement);
    const removed = movement.inflows[0];

    if (removed === undefined) {
      throw new Error("the fixture must carry an inflow");
    }

    await clear();
    await ledgerRepository.upsertEvents(events);
    await ledgerRepository.upsertGroups([group]);
    await deleteStoredLedgerEvent(removed.id);

    const remaining = await listEvents();

    expect(remaining.some((event) => event.id === removed.id)).toBe(false);
    expect(await listGroups()).toEqual([group]);
    expect(resolveGroups(remaining, [group])).toEqual([]);
    expect(remaining).toEqual(
      events.filter((event) => event.id !== removed.id),
    );
  });

  it("re-derives the lots from the remaining log with no stored figure updated", async () => {
    const before = computeLots(await listEvents(), FIFO_LOT_STRATEGY, []);
    const removed = before.lots.find(
      (lot) => lot.acquisitionEventId === "evt_buy_1",
    );

    await deleteStoredLedgerEvent("evt_buy_1");

    const after = computeLots(await listEvents(), FIFO_LOT_STRATEGY, []);

    expect(removed?.satsRemaining).toBeGreaterThan(0);
    expect(
      after.lots.some((lot) => lot.acquisitionEventId === "evt_buy_1"),
    ).toBe(false);
    expect(heldSats(after.lots)).toBe(
      heldSats(before.lots) - (removed?.satsRemaining ?? 0),
    );
    expect(after.totalBasisMinor).toBe(
      before.totalBasisMinor - (removed?.basisMinor ?? 0),
    );
  });
});

describe("restoreStoredLedgerEvent", () => {
  const capturedRow = async (id: string): Promise<LedgerEvent> => {
    const captured = await deleteStoredLedgerEvent(id);
    if (captured === null) {
      throw new Error(`no captured row for ${id}`);
    }
    return captured;
  };

  it("undo puts the row back and leaves no tombstone", async () => {
    await upsertSources(makeDemoSources());
    const before = await storedRow("evt_buy_1");
    const captured = await capturedRow("evt_buy_1");

    expect(captured).toEqual(before);
    expect(await listDeletedEvents()).toEqual([
      {
        id: "evt_buy_1",
        deletedAt: expect.any(Number),
        occurredAt: before.occurredAt,
        type: "acquisition",
        sats: 116_300,
        sourceLabel: "Strike",
        description: "Via an on-chain transaction",
      },
    ]);

    await db.sources.update("src_strike", { label: "Renamed Strike" });
    const transaction = vi.spyOn(db, "transaction");
    const restored = await restoreStoredLedgerEvent(captured);

    expect(restored).toEqual(before);
    expect(
      (await listEvents()).filter((event) => event.id === "evt_buy_1"),
    ).toEqual([before]);
    expect(await listDeletedEvents()).toEqual([]);
    expect(db.verno).toBe(13);
    expect(transaction).toHaveBeenCalledTimes(1);
    expect(transaction).toHaveBeenCalledWith(
      "rw",
      [db.events, db["deleted-events"]],
      expect.any(Function),
    );
    transaction.mockRestore();
  });

  it("undo leaves the survivor, the group and the utxo row as the deletion left them", async () => {
    await upsertSources(makeDemoSources());
    const { group } = groupMovement(makeShortfallMovement());
    await ledgerRepository.upsertGroups([group]);
    const survivorBefore = transferAt(
      await listEvents(),
      "evt_transfer_out_paired",
    );
    const utxo = makeUtxo("src_wallet_undo", "aa".repeat(32), 0, {
      linkedEventId: "evt_transfer_in_paired",
    });
    await seedWallet("src_wallet_undo", [utxo]);
    const captured = await capturedRow("evt_transfer_in_paired");
    const afterDelete = await listEvents();

    expect(transferAt(afterDelete, "evt_transfer_out_paired")).toEqual(
      survivorBefore,
    );
    expect(await listGroups()).toEqual([group]);
    expect(await listUtxos("src_wallet_undo")).toEqual([utxo]);
    expect(
      computeLots(afterDelete, FIFO_LOT_STRATEGY, []).brokenPairEventIds,
    ).toContain("evt_transfer_out_paired");

    expect(await restoreStoredLedgerEvent(captured)).toEqual(captured);

    const afterUndo = await listEvents();

    expect(await storedRow("evt_transfer_in_paired")).toEqual(captured);
    expect(transferAt(afterUndo, "evt_transfer_out_paired")).toEqual(
      survivorBefore,
    );
    expect(await listGroups()).toEqual([group]);
    expect(resolveGroups(afterUndo, [group])).toEqual([]);
    expect(await listUtxos("src_wallet_undo")).toEqual([utxo]);
    expect(
      computeLots(afterUndo, FIFO_LOT_STRATEGY, []).brokenPairEventIds,
    ).not.toContain("evt_transfer_out_paired");
  });

  it("undo rejoins a group with its member back so the group applies again", async () => {
    const movement = makeShortfallMovement();
    const { events, group } = groupMovement(movement);
    const member = movement.inflows[0];

    if (member === undefined) {
      throw new Error("the fixture must carry an inflow");
    }

    await clear();
    await ledgerRepository.upsertEvents(events);
    await ledgerRepository.upsertGroups([group]);
    const captured = await capturedRow(member.id);

    expect(resolveGroups(await listEvents(), [group])).toEqual([]);

    expect(await restoreStoredLedgerEvent(captured)).toEqual(captured);

    const applicable = resolveGroups(await listEvents(), [group]);

    expect(applicable.map(({ group: appliedGroup }) => appliedGroup)).toEqual([
      group,
    ]);
    expect(applicable[0]?.members.map(({ id }) => id)).toContain(member.id);
    expect(await listGroups()).toEqual([group]);
  });

  it("undo refuses an entry whose source is gone", async () => {
    await upsertSources(makeDemoSources());
    const captured = await capturedRow("evt_buy_1");
    await db.sources.delete("src_strike");
    const before = await listEvents();

    expect(await restoreStoredLedgerEvent(captured)).toBeNull();
    expect(await listEvents()).toEqual(before);
    expect((await listEvents()).some((event) => event.id === "evt_buy_1")).toBe(
      false,
    );
    expect(await listDeletedEvents()).toEqual([
      {
        id: "evt_buy_1",
        deletedAt: expect.any(Number),
        occurredAt: captured.occurredAt,
        type: "acquisition",
        sats: 116_300,
        sourceLabel: "Strike",
        description: "Via an on-chain transaction",
      },
    ]);
  });

  it("undo restores an entry whose sourceId is null", async () => {
    const orphan: LedgerEvent = {
      ...(await storedRow("evt_buy_1")),
      sourceId: null,
      sourceLabel: null,
    };
    await clear();
    await upsertEvents([orphan]);
    const captured = await capturedRow("evt_buy_1");

    expect(captured).toEqual(orphan);
    expect(await restoreStoredLedgerEvent(captured)).toEqual(orphan);
    expect(await storedRow("evt_buy_1")).toEqual(orphan);
    expect(await listDeletedEvents()).toEqual([]);
  });

  it("a producer pass after undo writes nothing for the restored id", async () => {
    await upsertSources(makeDemoSources());
    const captured = await capturedRow("evt_buy_1");
    await restoreStoredLedgerEvent(captured);
    const deletedIds = (await listDeletedEvents()).map((mark) => mark.id);
    const merged = mergeImportedEvents(
      await listEvents(),
      makeDemoLedgerEvents(),
      Date.now(),
      deletedIds,
    );

    expect(
      merged.events.filter((event) => event.id === "evt_buy_1"),
    ).toHaveLength(1);
    expect(merged.events.find((event) => event.id === "evt_buy_1")).toEqual(
      captured,
    );
    expect(new Set(merged.events.map((event) => event.id)).size).toBe(
      merged.events.length,
    );
    expect(merged.skipped).toBe(0);
  });
});

describe("the tombstone a deletion leaves", () => {
  const occurredAtOf = async (id: string): Promise<number | undefined> =>
    (await listEvents()).find((event) => event.id === id)?.occurredAt;

  it("C1 — writes provenance with the id and deletedAt and removes the row in one transaction", async () => {
    const transaction = vi.spyOn(db, "transaction");
    const occurredAt = await occurredAtOf("evt_buy_1");
    const at = Date.now();

    expect(await deleteStoredLedgerEvent("evt_buy_1")).toMatchObject({
      id: "evt_buy_1",
    });

    const marks = await listDeletedEvents();
    const [mark] = marks;

    expect(transaction).toHaveBeenCalledTimes(1);
    expect(transaction).toHaveBeenCalledWith(
      "rw",
      [db.events, db["deleted-events"]],
      expect.any(Function),
    );
    expect((await listEvents()).some((event) => event.id === "evt_buy_1")).toBe(
      false,
    );
    expect(marks).toHaveLength(1);
    expect(mark?.id).toBe("evt_buy_1");
    expect(mark?.deletedAt).toBeGreaterThanOrEqual(at);
    expect(mark?.deletedAt).toBeLessThanOrEqual(Date.now());
    expect(mark?.deletedAt).not.toBe(occurredAt);
    expect(mark).toEqual({
      id: "evt_buy_1",
      deletedAt: mark?.deletedAt,
      occurredAt,
      type: "acquisition",
      sats: 116_300,
      sourceLabel: "Strike",
      description: "Via an on-chain transaction",
    });
  });

  it("C1 — a later source rename leaves the captured sourceLabel unchanged", async () => {
    await upsertSources(makeDemoSources());
    await deleteStoredLedgerEvent("evt_buy_1");

    await db.sources.update("src_strike", { label: "Renamed Strike" });
    await db.sources.delete("src_strike");

    expect(await listDeletedEvents()).toEqual([
      {
        id: "evt_buy_1",
        deletedAt: expect.any(Number),
        occurredAt: expect.any(Number),
        type: "acquisition",
        sats: 116_300,
        sourceLabel: "Strike",
        description: "Via an on-chain transaction",
      },
    ]);
  });

  it("C1 — copies a null sourceLabel and description as null", async () => {
    const row: LedgerEvent = {
      ...(await storedRow("evt_buy_1")),
      sourceId: null,
      sourceLabel: null,
      description: null,
    };
    await clear();
    await upsertEvents([row]);

    await deleteStoredLedgerEvent("evt_buy_1");

    expect(await listDeletedEvents()).toEqual([
      {
        id: "evt_buy_1",
        deletedAt: expect.any(Number),
        occurredAt: row.occurredAt,
        type: row.type,
        sats: row.sats,
        sourceLabel: null,
        description: null,
      },
    ]);
  });

  it("C2 — a seeded legacy tombstone with no provenance is not rewritten", async () => {
    await db["deleted-events"].put({ id: "evt_buy_1", deletedAt: 5 });

    await ledgerRepository.deleteEvents(["evt_buy_1"], 999);

    expect(await db["deleted-events"].get("evt_buy_1")).toEqual({
      id: "evt_buy_1",
      deletedAt: 5,
    });
    expect(await listDeletedEvents()).toEqual([
      { id: "evt_buy_1", deletedAt: 5 },
    ]);
  });

  it("C2 — a second deletion of the same id writes nothing and keeps the first deletedAt", async () => {
    await deleteStoredLedgerEvent("evt_buy_1");
    const first = await db["deleted-events"].get("evt_buy_1");

    await ledgerRepository.deleteEvents(
      ["evt_buy_1"],
      (first?.deletedAt ?? 0) + 1_000,
    );

    expect(await db["deleted-events"].get("evt_buy_1")).toEqual(first);
    expect(await deleteStoredLedgerEvent("evt_buy_1")).toBeNull();
    expect(await deleteStoredLedgerEvent("evt_missing")).toBeNull();
    expect(await listDeletedEvents()).toEqual(
      first === undefined ? [] : [first],
    );
  });

  it("C3 — a failed removal leaves both stores exactly as they were", async () => {
    const eventsBefore = await listEvents();
    const marksBefore = await listDeletedEvents();

    vi.spyOn(db.events, "bulkDelete").mockRejectedValueOnce(
      new Error("quota exceeded"),
    );

    await expect(deleteStoredLedgerEvent("evt_buy_1")).rejects.toThrow(
      "quota exceeded",
    );

    expect(await listEvents()).toEqual(eventsBefore);
    expect(await listDeletedEvents()).toEqual(marksBefore);
  });

  it("C10 — an account emptied by deletions reads a zero count and keeps its source row and key", async () => {
    await upsertSources(makeDemoSources());
    await saveStrikeKey("src_strike", "fake-strike-key-for-tests");

    const events = await listEvents();
    const sourcesBefore = await listSources();
    const keyIdsBefore = await listStrikeKeySourceIds();
    const owned = events.filter((event) => event.sourceId === "src_strike");

    expect(owned.length).toBeGreaterThan(0);

    for (const event of owned) {
      expect(await deleteStoredLedgerEvent(event.id)).toMatchObject({
        id: event.id,
      });
    }

    expect(
      (await listEvents()).filter((event) => event.sourceId === "src_strike"),
    ).toEqual([]);
    expect(await countEvents()).toBe(events.length - owned.length);
    expect(await listDeletedEvents()).toHaveLength(owned.length);
    expect(await listSources()).toEqual(sourcesBefore);
    expect(await listStrikeKeySourceIds()).toEqual(keyIdsBefore);
  });
});

describe("reassignStoredLedgerEvent", () => {
  beforeEach(async () => {
    await upsertSources(makeDemoSources());
  });

  it("writes the id and the label from one stored source row", async () => {
    const updated = await reassignStoredLedgerEvent("evt_buy_1", "src_cold");

    expect(updated?.sourceId).toBe("src_cold");
    expect(updated?.sourceLabel).toBe("Cold storage");

    const stored = (await listEvents()).find(
      (event) => event.id === "evt_buy_1",
    );

    expect(stored?.sourceId).toBe("src_cold");
    expect(stored?.sourceLabel).toBe("Cold storage");
  });

  it("keeps the event's identity and pairing fields", async () => {
    const updated = await reassignStoredLedgerEvent(
      "evt_transfer_out_paired",
      "src_cold",
    );

    expect(updated?.id).toBe("evt_transfer_out_paired");
    expect(updated?.externalId).toBe("strike_withdrawal_paired");
    expect(
      transferAt([...(updated ? [updated] : [])], "evt_transfer_out_paired")
        ?.pairedEventId,
    ).toBe("evt_transfer_in_paired");
    expect(
      transferAt([...(updated ? [updated] : [])], "evt_transfer_out_paired")
        ?.pairingStatus,
    ).toBe("paired");
  });

  it("refuses a target that is not stored", async () => {
    const before = await listEvents();

    expect(
      await reassignStoredLedgerEvent("evt_buy_1", "src_missing"),
    ).toBeNull();
    expect(await listEvents()).toEqual(before);
  });

  it("returns null when the event is not stored", async () => {
    expect(
      await reassignStoredLedgerEvent("evt_missing", "src_cold"),
    ).toBeNull();
  });

  it("writes nothing when the pair already names the target", async () => {
    const before = await listEvents();

    const updated = await reassignStoredLedgerEvent("evt_buy_1", "src_strike");

    expect(updated?.updatedAt).toBe(
      before.find((event) => event.id === "evt_buy_1")?.updatedAt,
    );
    expect(await listEvents()).toEqual(before);
  });

  it("leaves a reassigned event's pair in place when the statement is imported again", async () => {
    await reassignStoredLedgerEvent("evt_buy_1", "src_cold");

    const merged = mergeImportedEvents(
      await listEvents(),
      makeDemoLedgerEvents(),
      Date.now(),
    );
    const event = merged.events.find(
      (candidate) => candidate.id === "evt_buy_1",
    );

    expect(event?.sourceId).toBe("src_cold");
    expect(event?.sourceLabel).toBe("Cold storage");
  });

  it("leaves every stored event resolving to a stored source and the backup carrying the same rows", async () => {
    await deleteStoredLedgerEvent("evt_buy_2");
    await reassignStoredLedgerEvent("evt_buy_1", "src_cold");

    const events = await listEvents();
    const sourceIds = await storedSourceIds();

    expect(
      events.every(
        (event) => event.sourceId === null || sourceIds.has(event.sourceId),
      ),
    ).toBe(true);

    const backup = await createBackup(PASSPHRASE, { iterations: 1_000 });
    const payload = await decryptBackup(backup.bytes, PASSPHRASE);
    const payloadSourceIds = new Set(
      payload.sources.map((source) => source.id),
    );

    expect(payload.events).toEqual(events);
    expect(
      payload.events.every(
        (event) =>
          event.sourceId === null || payloadSourceIds.has(event.sourceId),
      ),
    ).toBe(true);

    await clear();
    await restoreBackup(backup.bytes, PASSPHRASE, {
      download: () => undefined,
      setPreferences: () => undefined,
    });

    expect(await listEvents()).toEqual(events);
  });
});

describe("setStoredLedgerEventText", () => {
  const EDIT_WALLET = { id: "src_edit_cold", label: "Edit cold" };
  const SPEND_TXID = "cc".repeat(32);
  const OUTFLOW_ID = makeLedgerEventId(
    LEDGER_EVENT_ID_NAMESPACE.walletSpend,
    `${EDIT_WALLET.id}:${SPEND_TXID}`,
  );

  const storedEvent = async (id: string): Promise<LedgerEvent> => {
    const event = (await listEvents()).find((candidate) => candidate.id === id);

    if (event === undefined) {
      throw new Error(`no stored event with the id ${id}`);
    }

    return event;
  };

  it("writes the two fields on the named row and leaves every other row alone", async () => {
    const before = await listEvents();
    const othersBefore = before.filter((event) => event.id !== "evt_buy_1");
    const groupsBefore = await listGroups();

    const updated = await setStoredLedgerEventText("evt_buy_1", {
      note: "rent",
      counterparty: "Ana",
    });

    expect(updated?.note).toBe("rent");
    expect(updated?.counterparty).toBe("Ana");
    expect(
      (await listEvents()).filter((event) => event.id !== "evt_buy_1"),
    ).toEqual(othersBefore);
    expect(await listGroups()).toEqual(groupsBefore);
  });

  it("changes nothing but the two text fields, updatedAt included", async () => {
    const before = await storedEvent("evt_buy_1");

    await setStoredLedgerEventText("evt_buy_1", {
      note: "rent",
      counterparty: "Ana",
    });

    const after = await storedEvent("evt_buy_1");

    expect({ ...after, note: null, counterparty: null }).toEqual({
      ...before,
      note: null,
      counterparty: null,
    });
    expect(after.updatedAt).toBe(before.updatedAt);
  });

  it("returns null and writes nothing for an id that is not stored", async () => {
    const before = await listEvents();

    const updated = await setStoredLedgerEventText("evt_missing", {
      note: "rent",
      counterparty: "Ana",
    });

    expect(updated).toBeNull();
    expect(await listEvents()).toEqual(before);
  });

  it("returns null and writes nothing when both values already match", async () => {
    const before = await storedEvent("evt_buy_1");
    const snapshot = await listEvents();
    const put = vi.spyOn(db.events, "bulkPut");

    const updated = await setStoredLedgerEventText("evt_buy_1", {
      note: before.note,
      counterparty: before.counterparty,
    });

    expect(updated).toBeNull();
    expect(put).not.toHaveBeenCalled();
    expect(await listEvents()).toEqual(snapshot);
  });

  it("rejects and leaves the stored row as it was when the write fails", async () => {
    const before = await storedEvent("evt_buy_1");

    vi.spyOn(db.events, "bulkPut").mockRejectedValueOnce(
      new Error("the event could not be written"),
    );

    await expect(
      setStoredLedgerEventText("evt_buy_1", {
        note: "rent",
        counterparty: "Ana",
      }),
    ).rejects.toThrow();

    expect(await storedEvent("evt_buy_1")).toEqual(before);
  });

  it("keeps the written value when the same statement is imported again", async () => {
    await setStoredLedgerEventText("evt_buy_1", {
      note: "rent",
      counterparty: "Ana",
    });

    const merged = mergeImportedEvents(
      await listEvents(),
      makeDemoLedgerEvents(),
      Date.now(),
    );
    const event = merged.events.find(
      (candidate) => candidate.id === "evt_buy_1",
    );

    expect(event?.note).toBe("rent");
    expect(event?.counterparty).toBe("Ana");
  });

  it("keeps the written value on a wallet-spend outflow through a rescan", async () => {
    await clearChainState();
    await clearSources();

    const outflow: SelfTransferOutEvent = {
      id: OUTFLOW_ID,
      type: "selfTransferOut",
      occurredAt: BLOCK_TIME,
      updatedAt: OLD_NOW,
      settlementCurrency: "EUR",
      sats: VALUE_SATS,
      feeSats: 500,
      description: null,
      note: "rent",
      sourceId: EDIT_WALLET.id,
      sourceLabel: EDIT_WALLET.label,
      counterparty: "Ana",
      externalId: `${EDIT_WALLET.id}:${SPEND_TXID}`,
      txid: SPEND_TXID,
      pairingStatus: "pending",
      pairedEventId: null,
    };
    const spent = makeUtxo(EDIT_WALLET.id, SPEND_TXID, 0, {
      spentByTxid: "dd".repeat(32),
      spentBlockHeight: BLOCK_HEIGHT,
      spentBlockTime: BLOCK_TIME,
      spentFeeSats: 500,
    });

    await upsertEvents([outflow]);
    await seedWallet(EDIT_WALLET.id, [spent]);

    await recordWalletReceipts({
      sourceId: EDIT_WALLET.id,
      sourceLabel: EDIT_WALLET.label,
      settlementCurrency: "EUR",
      now: OLD_NOW,
      walletSources: [],
    });

    const after = await storedEvent(OUTFLOW_ID);

    expect(after.note).toBe("rent");
    expect(after.counterparty).toBe("Ana");
    expect(after.updatedAt).toBe(OLD_NOW);
  });
});
