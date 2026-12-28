import "fake-indexeddb/auto";
import type {
  LedgerEvent,
  SelfTransferInEvent,
  SelfTransferOutEvent,
} from "@satbasis/core";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { db } from "./client";
import {
  applyAutomaticPairing,
  clear,
  listEvents,
  listGroups,
  upsertEvents,
} from "./index";

const TXID = "ab".repeat(32);
const OTHER_TXID = "cd".repeat(32);

const makeTransferOut = (
  overrides: Partial<SelfTransferOutEvent> = {},
): SelfTransferOutEvent => ({
  id: "evt_out",
  type: "selfTransferOut",
  occurredAt: 1_700_000_000_000,
  updatedAt: 1_700_000_000_000,
  settlementCurrency: "EUR",
  sats: 2_000_000,
  feeSats: 500,
  description: "to cold storage",
  note: null,
  sourceId: "src_strike",
  sourceLabel: "Strike",
  counterparty: null,
  externalId: "strike-out",
  txid: TXID,
  pairingStatus: "pending",
  pairedEventId: null,
  ...overrides,
});

const makeTransferIn = (
  overrides: Partial<SelfTransferInEvent> = {},
): SelfTransferInEvent => ({
  ...makeTransferOut({ id: "evt_in", externalId: "strike-in" }),
  type: "selfTransferIn",
  sats: 1_800_000,
  ...overrides,
});

const byId = (events: readonly LedgerEvent[], id: string): LedgerEvent => {
  const event = events.find((candidate) => candidate.id === id);

  if (event === undefined) {
    throw new Error(`no stored event with id ${id}`);
  }

  return event;
};

beforeEach(async () => {
  await db.open();
  await clear();
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe("applyAutomaticPairing", () => {
  it("pairs a unique pending outflow and inflow in the store", async () => {
    const outflow = makeTransferOut();
    const inflow = makeTransferIn();

    await upsertEvents([outflow, inflow]);

    const updates = await applyAutomaticPairing(9_999);

    expect(updates).toHaveLength(2);
    expect(byId(await listEvents(), "evt_out")).toEqual({
      ...outflow,
      pairingStatus: "paired",
      pairedEventId: "evt_in",
      updatedAt: 9_999,
    });
    expect(byId(await listEvents(), "evt_in")).toEqual({
      ...inflow,
      pairingStatus: "paired",
      pairedEventId: "evt_out",
      updatedAt: 9_999,
    });
    expect(await listGroups()).toEqual([]);
  });

  it("opens no transaction and leaves events untouched when no unique pair exists", async () => {
    const nullHashOut = makeTransferOut({ id: "evt_out", txid: null });
    const hashedIn = makeTransferIn({ id: "evt_in", txid: TXID });
    const mismatchIn = makeTransferIn({
      id: "evt_mismatch",
      txid: OTHER_TXID,
    });

    await upsertEvents([nullHashOut, hashedIn, mismatchIn]);

    const transaction = vi.spyOn(db, "transaction");
    const updates = await applyAutomaticPairing(9_999);

    expect(updates).toEqual([]);
    expect(transaction).not.toHaveBeenCalled();
    const stored = await listEvents();

    expect(byId(stored, nullHashOut.id)).toEqual(nullHashOut);
    expect(byId(stored, hashedIn.id)).toEqual(hashedIn);
    expect(byId(stored, mismatchIn.id)).toEqual(mismatchIn);
  });

  it("rolls every candidate back when the pairing write fails midway", async () => {
    const outflow = makeTransferOut();
    const inflow = makeTransferIn();

    await upsertEvents([outflow, inflow]);

    const realBulkPut = db.events.bulkPut;
    const failingWrite = async (
      rows: readonly LedgerEvent[],
    ): Promise<string> => {
      await realBulkPut.call(db.events, rows.slice(0, 1));
      throw new Error("the second event could not be written");
    };
    vi.spyOn(db.events, "bulkPut").mockImplementationOnce(
      failingWrite as unknown as typeof db.events.bulkPut,
    );

    await expect(applyAutomaticPairing(9_999)).rejects.toThrow(
      "the second event could not be written",
    );

    expect(byId(await listEvents(), "evt_out")).toEqual(outflow);
    expect(byId(await listEvents(), "evt_in")).toEqual(inflow);
  });
});
