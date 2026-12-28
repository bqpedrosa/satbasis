import type {
  AcquisitionEvent,
  SelfTransferInEvent,
  SelfTransferOutEvent,
  UnknownBasisAcquisitionEvent,
} from "@satbasis/core";
import { beforeEach, describe, expect, it } from "vitest";
import { db } from "./client";
import {
  clear,
  type GroupWritten,
  groupStoredLedgerEvents,
  ledgerRepository,
  listEvents,
  listGroups,
  pairStoredLedgerEvents,
  ungroupStoredLedgerEvents,
  unpairStoredLedgerEvents,
  upsertEvents,
} from "./index";

const T0 = 1_700_000_000_000;

const acquisition = (
  id: string,
  sats: number,
  amountMinor: number,
): AcquisitionEvent => ({
  id,
  type: "acquisition",
  occurredAt: T0,
  updatedAt: T0,
  settlementCurrency: "EUR",
  sats,
  feeSats: null,
  description: null,
  note: null,
  sourceId: "src_exchange",
  sourceLabel: "Exchange",
  counterparty: null,
  externalId: id,
  txid: null,
  amountMinor,
  basisProvenance: "recorded",
  classification: null,
});

const outflow = (id: string, sats: number): SelfTransferOutEvent => ({
  id,
  type: "selfTransferOut",
  occurredAt: T0 + 1_000,
  updatedAt: T0 + 1_000,
  settlementCurrency: "EUR",
  sats,
  feeSats: 0,
  description: null,
  note: null,
  sourceId: "src_exchange",
  sourceLabel: "Exchange",
  counterparty: null,
  externalId: id,
  txid: null,
  pairingStatus: "pending",
  pairedEventId: null,
});

const receipt = (id: string, sats: number): UnknownBasisAcquisitionEvent => ({
  id,
  type: "unknownBasisAcquisition",
  occurredAt: T0 + 2_000,
  updatedAt: T0 + 2_000,
  settlementCurrency: "EUR",
  sats,
  feeSats: null,
  description: null,
  note: null,
  sourceId: "src_wallet",
  sourceLabel: "Ledger",
  counterparty: null,
  externalId: `${id}:0`,
  txid: id,
  amountMinor: null,
  basisProvenance: "unknown",
  classification: null,
});

const mustWrite = async (
  outflowIds: string[],
  inflowIds: string[],
): Promise<GroupWritten> => {
  const written = await groupStoredLedgerEvents(outflowIds, inflowIds);

  if (written === null || written.outcome !== "written") {
    throw new Error("the fixture must group");
  }

  return written;
};

const seed = async () => {
  await upsertEvents([
    acquisition("evt_buy", 200_000, 20_000),
    outflow("evt_out_a", 100_000),
    outflow("evt_out_b", 100_000),
    receipt("evt_tx_a", 100_000),
    receipt("evt_tx_b", 100_000),
  ]);
};

beforeEach(async () => {
  await clear();
  await seed();
});

describe("groupStoredLedgerEvents", () => {
  it("re-decides the receipts in place and marks the outflows paired in one write", async () => {
    const result = await mustWrite(
      ["evt_out_a", "evt_out_b"],
      ["evt_tx_a", "evt_tx_b"],
    );

    expect(result.group.redecidedInflowIds.sort()).toEqual([
      "evt_tx_a",
      "evt_tx_b",
    ]);

    const events = await listEvents();
    const outA = events.find((event) => event.id === "evt_out_a");
    const txA = events.find((event) => event.id === "evt_tx_a");

    expect(outA).toMatchObject({
      type: "selfTransferOut",
      pairingStatus: "paired",
      pairedEventId: null,
    });
    expect(txA).toMatchObject({
      id: "evt_tx_a",
      type: "selfTransferIn",
      externalId: "evt_tx_a:0",
      txid: "evt_tx_a",
      pairingStatus: "paired",
      pairedEventId: null,
    });
    expect(await listGroups()).toEqual([result.group]);
  });

  it("refuses an excess group and writes neither the group nor a re-decided receipt", async () => {
    const before = await listEvents();
    const result = await groupStoredLedgerEvents(
      ["evt_out_a"],
      ["evt_tx_a", "evt_tx_b"],
    );

    expect(result).toEqual({
      outcome: "refused",
      excessSats: 100_000,
      message: expect.stringContaining("100000"),
    });
    expect(await listEvents()).toEqual(before);
    expect(await listGroups()).toEqual([]);
  });

  it("refuses a receipt a person valued and one already claimed", async () => {
    await upsertEvents([
      {
        ...receipt("evt_tx_c", 100_000),
        amountMinor: 10_000,
        basisProvenance: "user",
        classification: "mining",
      },
    ]);

    expect(
      await groupStoredLedgerEvents(["evt_out_a"], ["evt_tx_c"]),
    ).toBeNull();

    await groupStoredLedgerEvents(["evt_out_a"], ["evt_tx_a"]);

    expect(
      await groupStoredLedgerEvents(["evt_out_b"], ["evt_tx_a"]),
    ).toBeNull();
  });
});

describe("ungroupStoredLedgerEvents", () => {
  it("restores the outflows to pending, the receipts to re-decidable receipts, and deletes the group", async () => {
    const written = await mustWrite(
      ["evt_out_a", "evt_out_b"],
      ["evt_tx_a", "evt_tx_b"],
    );

    await ungroupStoredLedgerEvents(written.group.id);

    const events = await listEvents();

    expect(await listGroups()).toEqual([]);
    expect(events.find((event) => event.id === "evt_out_a")).toMatchObject({
      pairingStatus: "pending",
      pairedEventId: null,
    });
    expect(events.find((event) => event.id === "evt_tx_a")).toMatchObject({
      type: "unknownBasisAcquisition",
      amountMinor: null,
      basisProvenance: "unknown",
      classification: null,
      externalId: "evt_tx_a:0",
    });
  });

  it("returns null for a group it does not hold", async () => {
    expect(await ungroupStoredLedgerEvents("grp_missing")).toBeNull();
  });
});

describe("pairing a group member", () => {
  it("refuses to pair by id an event a group claims", async () => {
    await mustWrite(["evt_out_a"], ["evt_tx_a"]);

    const before = await listEvents();

    expect(await pairStoredLedgerEvents("evt_out_a", "evt_tx_a")).toBeNull();
    expect(await listEvents()).toEqual(before);
    expect(await listGroups()).toHaveLength(1);
  });

  it("leaves a group standing when unlink is asked for one of its members", async () => {
    await mustWrite(["evt_out_a"], ["evt_tx_a"]);

    const before = await listEvents();

    await unpairStoredLedgerEvents("evt_out_a");

    expect(await listEvents()).toEqual(before);
    expect(await listGroups()).toHaveLength(1);
  });

  it("refuses a pair whose inflow exceeds the outflow's net and writes nothing", async () => {
    const excessInflow: SelfTransferInEvent = {
      id: "evt_tx_excess",
      type: "selfTransferIn",
      occurredAt: T0 + 2_000,
      updatedAt: T0 + 2_000,
      settlementCurrency: "EUR",
      sats: 120_000,
      feeSats: null,
      description: null,
      note: null,
      sourceId: "src_wallet",
      sourceLabel: "Ledger",
      counterparty: null,
      externalId: "evt_tx_excess:0",
      txid: "evt_tx_excess",
      pairingStatus: "pending",
      pairedEventId: null,
    };

    await upsertEvents([excessInflow]);
    const before = await listEvents();

    expect(
      await pairStoredLedgerEvents("evt_out_a", "evt_tx_excess"),
    ).toBeNull();
    expect(await listEvents()).toEqual(before);
  });
});

describe("the group store", () => {
  it("reads groups back with the contract's shape", async () => {
    await ledgerRepository.upsertGroups([
      {
        id: "grp_contract",
        createdAt: 1,
        updatedAt: 1,
        outflowEventIds: ["evt_out_a"],
        inflowEventIds: ["evt_tx_a"],
        redecidedInflowIds: [],
      },
    ]);

    expect(await db["transfer-groups"].get("grp_contract")).toEqual({
      id: "grp_contract",
      createdAt: 1,
      updatedAt: 1,
      outflowEventIds: ["evt_out_a"],
      inflowEventIds: ["evt_tx_a"],
      redecidedInflowIds: [],
    });
  });
});
