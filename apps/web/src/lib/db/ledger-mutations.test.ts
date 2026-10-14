import type { LedgerEvent } from "@zk-sats/core";
import { makeDemoLedgerEvents } from "@zk-sats/core/fixtures";
import { beforeEach, describe, expect, it } from "vitest";
import { transferAt } from "../../test/ledger-helpers";
import {
  classifyStoredLedgerEvent,
  clear,
  listEvents,
  pairStoredLedgerEvents,
  unpairStoredLedgerEvents,
  upsertEvents,
} from "./index";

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
