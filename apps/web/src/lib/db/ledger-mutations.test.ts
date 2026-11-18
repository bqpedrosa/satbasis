import {
  computeLots,
  FIFO_LOT_STRATEGY,
  type LedgerEvent,
  mergeImportedEvents,
  resolveGroups,
} from "@zk-sats/core";
import {
  makeDemoLedgerEvents,
  makeDemoSources,
  makeShortfallMovement,
} from "@zk-sats/core/fixtures";
import { beforeEach, describe, expect, it } from "vitest";
import { createBackup, decryptBackup, restoreBackup } from "@/lib/backup";
import { groupMovement, transferAt } from "../../test/ledger-helpers";
import { db } from "./client";
import {
  classifyStoredLedgerEvent,
  clear,
  deleteStoredLedgerEvent,
  ledgerRepository,
  listEvents,
  listGroups,
  listSources,
  listStrikeKeySourceIds,
  pairStoredLedgerEvents,
  readStrikeKey,
  reassignStoredLedgerEvent,
  saveStrikeKey,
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
      "unpaired",
    );
    expect(
      transferAt(events, "evt_transfer_in_paired")?.pairedEventId,
    ).toBeNull();
    expect(transferAt(events, "evt_transfer_in_paired")?.pairingStatus).toBe(
      "unpaired",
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

    expect(await deleteStoredLedgerEvent("evt_transfer_in_paired")).toBe(true);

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

    expect(await deleteStoredLedgerEvent("evt_missing")).toBe(false);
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
    expect(await deleteStoredLedgerEvent("evt_buy_1")).toBe(true);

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
