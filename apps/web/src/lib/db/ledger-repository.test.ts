import "fake-indexeddb/auto";
import type {
  AcquisitionEvent,
  DisposalEvent,
  LedgerEvent,
  LedgerEventPageQuery,
  SelfTransferInEvent,
  SelfTransferOutEvent,
  UnknownBasisAcquisitionEvent,
} from "@satbasis/core";
import { classifyLedgerReceipt } from "@satbasis/core";
import { beforeEach, describe, expect, it } from "vitest";
import { db } from "./client";
import {
  clear,
  countEvents,
  getEvent,
  ledgerRepository,
  listEvents,
  queryEventPage,
  upsertEvents,
} from "./index";

const makeAcquisition = (id: string, occurredAt: number): AcquisitionEvent => ({
  id,
  type: "acquisition",
  occurredAt,
  updatedAt: occurredAt,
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
  amountMinor: 1_000,
  basisProvenance: "recorded",
  classification: null,
});

const makeDisposal = (id: string, occurredAt: number): DisposalEvent => ({
  id,
  type: "disposal",
  occurredAt,
  updatedAt: occurredAt,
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
  amountMinor: 1_000,
  basisProvenance: "recorded",
});

const makeTransferOut = (
  id: string,
  occurredAt: number,
): SelfTransferOutEvent => ({
  id,
  type: "selfTransferOut",
  occurredAt,
  updatedAt: occurredAt,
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
  pairingStatus: "pending",
  pairedEventId: null,
});

const makeTransferIn = (
  id: string,
  occurredAt: number,
): SelfTransferInEvent => ({
  id,
  type: "selfTransferIn",
  occurredAt,
  updatedAt: occurredAt,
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
  pairingStatus: "pending",
  pairedEventId: null,
});

const ACQUISITIONS = Array.from({ length: 7 }, (_, index) =>
  makeAcquisition(`evt_a${index}`, 100 + index),
);
const DISPOSALS = Array.from({ length: 5 }, (_, index) =>
  makeDisposal(`evt_d${index}`, 200 + index),
);
const SEEDED = [...ACQUISITIONS, ...DISPOSALS];

const SOURCE_SEEDED: LedgerEvent[] = [
  {
    ...makeAcquisition("evt_a1", 100),
    sourceId: "src_alpha",
    sourceLabel: "Alpha",
  },
  {
    ...makeAcquisition("evt_b1", 105),
    sourceId: "src_beta",
    sourceLabel: "Beta",
  },
  { ...makeDisposal("evt_null1", 108) },
  {
    ...makeDisposal("evt_a2", 110),
    sourceId: "src_alpha",
    sourceLabel: "Alpha",
  },
  {
    ...makeAcquisition("evt_removed1", 115),
    sourceId: "src_removed",
    sourceLabel: "Alpha",
  },
  {
    ...makeAcquisition("evt_a3", 120),
    sourceId: "src_alpha",
    sourceLabel: "Alpha",
  },
  {
    ...makeDisposal("evt_b2", 125),
    sourceId: "src_beta",
    sourceLabel: "Beta",
  },
  {
    ...makeAcquisition("evt_a4", 120),
    sourceId: "src_alpha",
    sourceLabel: "Alpha",
  },
  {
    ...makeAcquisition("evt_null2", 130),
    sourceLabel: "Alpha",
  },
  {
    ...makeAcquisition("evt_b3", 135),
    sourceId: "src_beta",
    sourceLabel: "Alpha",
  },
];

const ALPHA_IDS_ASC = ["evt_a1", "evt_a2", "evt_a3", "evt_a4"];
const ALPHA_IDS_DESC = ["evt_a4", "evt_a3", "evt_a2", "evt_a1"];
const BETA_IDS_ASC = ["evt_b1", "evt_b2", "evt_b3"];
const IN_RANGE_ASC = [
  "evt_b1",
  "evt_null1",
  "evt_a2",
  "evt_removed1",
  "evt_a3",
  "evt_a4",
  "evt_b2",
];
const IN_RANGE_DESC = [
  "evt_b2",
  "evt_a4",
  "evt_a3",
  "evt_removed1",
  "evt_a2",
  "evt_null1",
  "evt_b1",
];
const SOURCE_SEEDED_ASC = [
  "evt_a1",
  "evt_b1",
  "evt_null1",
  "evt_a2",
  "evt_removed1",
  "evt_a3",
  "evt_a4",
  "evt_b2",
  "evt_null2",
  "evt_b3",
];

const ids = (events: readonly LedgerEvent[]): string[] =>
  events.map((event) => event.id);

const expectedIds = (
  type: LedgerEventPageQuery["type"],
  order: "asc" | "desc",
): string[] => {
  const scope =
    type === undefined ? SEEDED : SEEDED.filter((event) => event.type === type);
  const sorted = [...scope].sort((left, right) =>
    order === "asc"
      ? left.occurredAt - right.occurredAt || left.id.localeCompare(right.id)
      : right.occurredAt - left.occurredAt || right.id.localeCompare(left.id),
  );

  return ids(sorted);
};

const walkOffsetPages = async (
  query: LedgerEventPageQuery,
  pageSize: number,
): Promise<string[]> => {
  const collected: string[] = [];

  for (let page = 1; page <= SEEDED.length + 1; page += 1) {
    const result = await queryEventPage({ ...query, page, pageSize });
    collected.push(...ids(result.data));

    if (result.data.length === 0) {
      break;
    }
  }

  return collected;
};

beforeEach(async () => {
  await db.open();
  await clear();
});

describe("upsertEvents", () => {
  it("stores an event by its id and replaces a repeated id", async () => {
    const original = makeAcquisition("evt_same", 100);
    const replacement = { ...original, description: "replaced" };

    await upsertEvents([original]);
    await upsertEvents([replacement]);

    const events = await listEvents();

    expect(events).toHaveLength(1);
    expect(events[0]?.description).toBe("replaced");
  });
});

describe("listEvents and clear", () => {
  it("returns every stored event", async () => {
    await upsertEvents(SEEDED);

    expect(await listEvents()).toHaveLength(SEEDED.length);
  });

  it("empties the store and survives closing and reopening the database", async () => {
    await upsertEvents(SEEDED);

    await clear();
    expect(await listEvents()).toEqual([]);

    db.close();
    await db.open();

    expect(await listEvents()).toEqual([]);
  });

  it("keeps stored events across closing and reopening the database", async () => {
    await upsertEvents(SEEDED);

    db.close();
    await db.open();

    expect(ids(await listEvents()).sort()).toEqual(ids(SEEDED).sort());
  });
});

describe("a stored tombstone and the ledger's reads", () => {
  it("C8 — reads, counts and pages exactly as they do with no tombstone stored", async () => {
    await upsertEvents(SEEDED);
    const before = {
      list: ids(await listEvents()).sort(),
      count: await countEvents(),
      page: ids((await queryEventPage({ pageSize: 100 })).data),
    };

    await db["deleted-events"].bulkPut([
      { id: "evt_gone", deletedAt: 1_700_000_000_000 },
    ]);

    expect({
      list: ids(await listEvents()).sort(),
      count: await countEvents(),
      page: ids((await queryEventPage({ pageSize: 100 })).data),
    }).toEqual(before);
    expect(await db["deleted-events"].toArray()).toEqual([
      { id: "evt_gone", deletedAt: 1_700_000_000_000 },
    ]);
  });

  it("C2 — reads a seeded legacy tombstone back unchanged without provenance", async () => {
    await db["deleted-events"].put({
      id: "evt_legacy_gone",
      deletedAt: 1_700_000_000_000,
    });

    expect(await ledgerRepository.listDeletedEvents()).toEqual([
      { id: "evt_legacy_gone", deletedAt: 1_700_000_000_000 },
    ]);
  });

  it("C19 — clear empties the tombstones with the events and the groups", async () => {
    await upsertEvents(SEEDED);
    await db["deleted-events"].bulkPut([
      { id: "evt_gone", deletedAt: 1_700_000_000_000 },
    ]);

    await clear();

    expect(await listEvents()).toEqual([]);
    expect(await db["transfer-groups"].toArray()).toEqual([]);
    expect(await db["deleted-events"].toArray()).toEqual([]);
  });
});

describe("queryEventPage", () => {
  it("walking offset pages under a type filter partitions the filtered set", async () => {
    await upsertEvents(SEEDED);

    for (const order of ["asc", "desc"] as const) {
      for (const type of [undefined, "acquisition"] as const) {
        const walked = await walkOffsetPages({ order, type }, 3);
        const expected = expectedIds(type, order);

        expect(walked).toEqual(expected);
        expect(new Set(walked).size).toBe(expected.length);
      }
    }
  });

  it("counts the filtered set, not the store", async () => {
    await upsertEvents(SEEDED);

    const filtered = await queryEventPage({
      type: "acquisition",
      page: 1,
      pageSize: 2,
    });
    const disposals = await queryEventPage({ type: "disposal" });
    const unfiltered = await queryEventPage({ page: 1, pageSize: 2 });

    expect(filtered.total).toBe(7);
    expect(disposals.total).toBe(5);
    expect(unfiltered.total).toBe(12);
  });

  it("returns no rows with the filtered total intact for a page past the end", async () => {
    await upsertEvents(SEEDED);

    for (const page of [1, 2, 3]) {
      const result = await queryEventPage({
        type: "acquisition",
        order: "asc",
        page,
        pageSize: 3,
      });

      expect(ids(result.data)).toEqual(
        expectedIds("acquisition", "asc").slice((page - 1) * 3, page * 3),
      );
      expect(result.data.length).toBeLessThanOrEqual(3);
      expect(result.total).toBe(7);
    }

    const pastEnd = await queryEventPage({
      type: "acquisition",
      order: "asc",
      page: 99,
      pageSize: 3,
    });

    expect(pastEnd.data).toEqual([]);
    expect(pastEnd.total).toBe(7);
  });

  it("defaults page to 1 and pageSize to 20 and bounds pageSize at 100", async () => {
    const extra = Array.from({ length: 13 }, (_, index) =>
      makeAcquisition(`evt_extra${index}`, 300 + index),
    );
    await upsertEvents([...SEEDED, ...extra]);

    const defaulted = await queryEventPage();
    const secondDefaultPage = await queryEventPage({ page: 2 });

    expect(defaulted.data).toHaveLength(20);
    expect(defaulted.total).toBe(25);
    expect(ids(defaulted.data)[0]).toBe("evt_extra12");
    expect(ids(defaulted.data)[19]).toBe("evt_a5");
    expect(ids(secondDefaultPage.data)).toEqual([
      "evt_a4",
      "evt_a3",
      "evt_a2",
      "evt_a1",
      "evt_a0",
    ]);
    expect(secondDefaultPage.total).toBe(25);

    const large = Array.from({ length: 105 }, (_, index) =>
      makeAcquisition(`evt_large${index}`, 1_000 + index),
    );
    await upsertEvents(large);

    const first = await queryEventPage({ pageSize: 101 });
    const second = await queryEventPage({ page: 2, pageSize: 101 });

    expect(first.data).toHaveLength(100);
    expect(first.total).toBe(130);
    expect(second.data).toHaveLength(30);
    expect(second.total).toBe(130);
  });

  it("orders by occurredAt with id as the tie-break in both directions", async () => {
    const pairOut = makeTransferOut("evt_pair_out", 100);
    const pairIn = makeTransferIn("evt_pair_in", 100);
    await upsertEvents([
      pairOut,
      makeAcquisition("evt_b", 100),
      pairIn,
      makeAcquisition("evt_a", 100),
      makeAcquisition("evt_c", 99),
    ]);

    const ascending = await queryEventPage({ order: "asc" });
    const descending = await queryEventPage({ order: "desc" });
    const expectedAscending = [
      "evt_c",
      "evt_a",
      "evt_b",
      "evt_pair_in",
      "evt_pair_out",
    ];
    const expectedDescending = [
      "evt_pair_out",
      "evt_pair_in",
      "evt_b",
      "evt_a",
      "evt_c",
    ];

    expect(ids(ascending.data)).toEqual(expectedAscending);
    expect(ids(descending.data)).toEqual(expectedDescending);

    await upsertEvents([
      {
        ...makeAcquisition("evt_a", 100),
        classification: "salary",
        description: "classified",
      },
      { ...pairOut, pairingStatus: "paired", pairedEventId: pairIn.id },
      { ...pairIn, pairingStatus: "paired", pairedEventId: pairOut.id },
    ]);

    const afterClassification = await queryEventPage({ order: "asc" });
    const afterPairingDescending = await queryEventPage({ order: "desc" });

    expect(ids(afterClassification.data)).toEqual(expectedAscending);
    expect(ids(afterPairingDescending.data)).toEqual(expectedDescending);
    expect(
      afterClassification.data.find((event) => event.id === pairOut.id),
    ).toMatchObject({ pairingStatus: "paired", pairedEventId: pairIn.id });
    expect(
      afterClassification.data.find((event) => event.id === pairIn.id),
    ).toMatchObject({ pairingStatus: "paired", pairedEventId: pairOut.id });
  });
});

describe("queryEventPage source filter", () => {
  it("filters by sourceId in occurredAt order with id tie-break in both directions", async () => {
    await upsertEvents(SOURCE_SEEDED);

    const ascending = await queryEventPage({
      sourceId: "src_alpha",
      order: "asc",
    });
    const descending = await queryEventPage({
      sourceId: "src_alpha",
      order: "desc",
    });

    expect(ids(ascending.data)).toEqual(ALPHA_IDS_ASC);
    expect(ascending.total).toBe(4);
    expect(ids(descending.data)).toEqual(ALPHA_IDS_DESC);
    expect(descending.total).toBe(4);
  });

  it("intersects source and type predicates and counts the intersected set", async () => {
    await upsertEvents(SOURCE_SEEDED);

    const alphaAcquisitions = await queryEventPage({
      sourceId: "src_alpha",
      type: "acquisition",
      order: "asc",
    });
    const alphaDisposals = await queryEventPage({
      sourceId: "src_alpha",
      type: "disposal",
      order: "asc",
    });
    const betaAcquisitions = await queryEventPage({
      sourceId: "src_beta",
      type: "acquisition",
      order: "asc",
    });

    expect(ids(alphaAcquisitions.data)).toEqual(["evt_a1", "evt_a3", "evt_a4"]);
    expect(alphaAcquisitions.total).toBe(3);
    expect(ids(alphaDisposals.data)).toEqual(["evt_a2"]);
    expect(alphaDisposals.total).toBe(1);
    expect(ids(betaAcquisitions.data)).toEqual(["evt_b1", "evt_b3"]);
    expect(betaAcquisitions.total).toBe(2);
  });

  it("matches no source selection for null or removed sourceId entries", async () => {
    await upsertEvents(SOURCE_SEEDED);

    for (const [sourceId, expected, total] of [
      ["src_alpha", ALPHA_IDS_ASC, 4],
      ["src_beta", BETA_IDS_ASC, 3],
    ] as const) {
      const result = await queryEventPage({ sourceId, order: "asc" });

      expect(ids(result.data)).toEqual(expected);
      expect(result.total).toBe(total);
      expect(ids(result.data)).not.toContain("evt_null1");
      expect(ids(result.data)).not.toContain("evt_null2");
      expect(ids(result.data)).not.toContain("evt_removed1");
    }
  });

  it("never consults sourceLabel when matching", async () => {
    await upsertEvents(SOURCE_SEEDED);

    const result = await queryEventPage({
      sourceId: "src_alpha",
      order: "asc",
    });

    expect(ids(result.data)).toEqual(ALPHA_IDS_ASC);
    expect(ids(result.data)).not.toContain("evt_b3");
    expect(ids(result.data)).not.toContain("evt_removed1");
    expect(ids(result.data)).not.toContain("evt_null2");
  });

  it("keeps null and removed entries reachable when sourceId is omitted", async () => {
    await upsertEvents(SOURCE_SEEDED);

    const unfiltered = await queryEventPage({ order: "asc" });
    const acquisitions = await queryEventPage({
      type: "acquisition",
      order: "asc",
    });

    expect(ids(unfiltered.data)).toEqual(SOURCE_SEEDED_ASC);
    expect(unfiltered.total).toBe(10);
    expect(ids(acquisitions.data)).toContain("evt_null2");
    expect(ids(acquisitions.data)).toContain("evt_removed1");
    expect(acquisitions.total).toBe(7);
  });

  it("walking offset pages under a source filter partitions that account's entries", async () => {
    await upsertEvents(SOURCE_SEEDED);

    for (const [order, expected] of [
      ["asc", ALPHA_IDS_ASC],
      ["desc", ALPHA_IDS_DESC],
    ] as const) {
      const walked = await walkOffsetPages({ sourceId: "src_alpha", order }, 2);

      expect(walked).toEqual(expected);
      expect(new Set(walked).size).toBe(expected.length);
    }
  });

  it("returns no rows with the source-filtered total intact for a page past the end", async () => {
    await upsertEvents(SOURCE_SEEDED);

    const pastEnd = await queryEventPage({
      sourceId: "src_alpha",
      order: "asc",
      page: 99,
      pageSize: 2,
    });
    const pastEndFiltered = await queryEventPage({
      sourceId: "src_alpha",
      type: "acquisition",
      order: "asc",
      page: 99,
      pageSize: 2,
    });

    expect(pastEnd.data).toEqual([]);
    expect(pastEnd.total).toBe(4);
    expect(pastEndFiltered.data).toEqual([]);
    expect(pastEndFiltered.total).toBe(3);
  });

  it("includes an entry at from and excludes an entry at to under a date range", async () => {
    await upsertEvents(SOURCE_SEEDED);

    for (const [order, expected] of [
      ["asc", IN_RANGE_ASC],
      ["desc", IN_RANGE_DESC],
    ] as const) {
      const result = await queryEventPage({ from: 105, to: 130, order });

      expect(ids(result.data)).toEqual(expected);
      expect(result.total).toBe(7);
      expect(ids(result.data)).toContain("evt_b1");
      expect(ids(result.data)).not.toContain("evt_a1");
      expect(ids(result.data)).not.toContain("evt_null2");
      expect(ids(result.data)).not.toContain("evt_b3");
    }
  });

  it("breaks occurredAt ties by id within a date range in both directions", async () => {
    await upsertEvents(SOURCE_SEEDED);

    for (const [order, expected] of [
      ["asc", ["evt_a3", "evt_a4"]],
      ["desc", ["evt_a4", "evt_a3"]],
    ] as const) {
      const result = await queryEventPage({ from: 120, to: 125, order });

      expect(ids(result.data)).toEqual(expected);
      expect(result.total).toBe(2);
    }
  });

  it("matches nothing for an inverted or equal date bound", async () => {
    await upsertEvents(SOURCE_SEEDED);

    for (const [from, to] of [
      [130, 105],
      [120, 120],
    ] as const) {
      const result = await queryEventPage({ from, to, order: "asc" });

      expect(result.data).toEqual([]);
      expect(result.total).toBe(0);
    }
  });

  it("applies each date bound independently and omitting both is unfiltered", async () => {
    await upsertEvents(SOURCE_SEEDED);

    const fromOnly = await queryEventPage({ from: 125, order: "asc" });
    const toOnly = await queryEventPage({ to: 110, order: "asc" });
    const unbounded = await queryEventPage({ order: "asc" });

    expect(ids(fromOnly.data)).toEqual(["evt_b2", "evt_null2", "evt_b3"]);
    expect(fromOnly.total).toBe(3);
    expect(ids(toOnly.data)).toEqual(["evt_a1", "evt_b1", "evt_null1"]);
    expect(toOnly.total).toBe(3);
    expect(ids(unbounded.data)).toEqual(SOURCE_SEEDED_ASC);
    expect(unbounded.total).toBe(10);
  });

  it("intersects type, source and date predicates and counts the intersected set", async () => {
    await upsertEvents(SOURCE_SEEDED);

    const alphaAcquisitions = await queryEventPage({
      sourceId: "src_alpha",
      type: "acquisition",
      from: 105,
      to: 130,
      order: "asc",
      pageSize: 1,
    });
    const alphaAnyType = await queryEventPage({
      sourceId: "src_alpha",
      from: 110,
      to: 131,
      order: "asc",
      pageSize: 2,
    });
    const alphaDisposalsLate = await queryEventPage({
      sourceId: "src_alpha",
      type: "disposal",
      from: 115,
      to: 130,
      order: "asc",
    });

    expect(ids(alphaAcquisitions.data)).toEqual(["evt_a3"]);
    expect(alphaAcquisitions.total).toBe(2);
    expect(ids(alphaAnyType.data)).toEqual(["evt_a2", "evt_a3"]);
    expect(alphaAnyType.total).toBe(3);
    expect(alphaDisposalsLate.data).toEqual([]);
    expect(alphaDisposalsLate.total).toBe(0);
  });

  it("walking offset pages under a date range partitions the in-range entries", async () => {
    await upsertEvents(SOURCE_SEEDED);

    for (const [order, expected] of [
      ["asc", IN_RANGE_ASC],
      ["desc", IN_RANGE_DESC],
    ] as const) {
      const walked = await walkOffsetPages({ from: 105, to: 130, order }, 3);

      expect(walked).toEqual(expected);
      expect(new Set(walked).size).toBe(expected.length);
    }
  });

  it("returns no rows with the date-filtered total intact for a page past the end", async () => {
    await upsertEvents(SOURCE_SEEDED);

    const pastEnd = await queryEventPage({
      from: 105,
      to: 130,
      order: "asc",
      page: 99,
      pageSize: 2,
    });
    const pastEndTyped = await queryEventPage({
      from: 105,
      to: 130,
      type: "acquisition",
      order: "asc",
      page: 99,
      pageSize: 2,
    });

    expect(pastEnd.data).toEqual([]);
    expect(pastEnd.total).toBe(7);
    expect(pastEndTyped.data).toEqual([]);
    expect(pastEndTyped.total).toBe(4);
  });
});

const makeUnknownBasis = (
  id: string,
  occurredAt: number,
  amountMinor: number | null,
  basisProvenance: UnknownBasisAcquisitionEvent["basisProvenance"] = "unknown",
  classification: UnknownBasisAcquisitionEvent["classification"] = null,
): UnknownBasisAcquisitionEvent => ({
  id,
  type: "unknownBasisAcquisition",
  occurredAt,
  updatedAt: occurredAt,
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
  amountMinor,
  basisProvenance,
  classification,
});

const BASIS_SEEDED: LedgerEvent[] = [
  {
    ...makeUnknownBasis("evt_nb_blank", 100, null),
    sourceId: "src_alpha",
    sourceLabel: "Alpha",
  },
  makeUnknownBasis("evt_nb_blank_classified", 101, null, "unknown", "salary"),
  makeUnknownBasis("evt_nb_amount", 103, 500),
  makeUnknownBasis("evt_nb_zero", 104, 0),
  makeUnknownBasis("evt_nb_estimated", 105, 700, "estimated"),
  {
    ...makeTransferIn("evt_nb_in_pending", 106),
    sourceId: "src_alpha",
    sourceLabel: "Alpha",
  },
  {
    ...makeTransferIn("evt_nb_in_unpaired", 107),
    pairingStatus: "unpaired",
    sourceId: "src_beta",
    sourceLabel: "Beta",
  },
  {
    ...makeTransferIn("evt_nb_in_paired", 108),
    pairingStatus: "paired",
    pairedEventId: "evt_nb_out_paired",
  },
  { ...makeTransferIn("evt_nb_in_group", 109), pairingStatus: "paired" },
  {
    ...makeTransferIn("evt_nb_in_dismissed", 110),
    pairingStatus: "dismissed",
  },
  {
    ...makeTransferIn("evt_nb_in_disposed", 111),
    pairingStatus: "disposed",
  },
  makeTransferOut("evt_nb_out_pending", 112),
  makeAcquisition("evt_nb_acquisition", 113),
  makeDisposal("evt_nb_disposal", 114),
];

const BASIS_MATCHED_ASC = [
  "evt_nb_blank",
  "evt_nb_blank_classified",
  "evt_nb_in_pending",
  "evt_nb_in_unpaired",
];

describe("queryEventPage no recorded basis filter", () => {
  it("matches a blank receipt and a pending or unpaired inflow, and no other variant (C1-C4)", async () => {
    await upsertEvents(BASIS_SEEDED);

    const result = await queryEventPage({
      basis: "noRecordedBasis",
      order: "asc",
    });

    expect(ids(result.data)).toEqual(BASIS_MATCHED_ASC);
    expect(result.total).toBe(4);
    expect(ids(result.data)).not.toContain("evt_nb_amount");
    expect(ids(result.data)).not.toContain("evt_nb_zero");
    expect(ids(result.data)).not.toContain("evt_nb_estimated");
    expect(ids(result.data)).not.toContain("evt_nb_in_paired");
    expect(ids(result.data)).not.toContain("evt_nb_in_group");
    expect(ids(result.data)).not.toContain("evt_nb_in_dismissed");
    expect(ids(result.data)).not.toContain("evt_nb_in_disposed");
    expect(ids(result.data)).not.toContain("evt_nb_out_pending");
    expect(ids(result.data)).not.toContain("evt_nb_acquisition");
    expect(ids(result.data)).not.toContain("evt_nb_disposal");
  });

  it("leaves every query unchanged when the basis selection is absent (C5)", async () => {
    await upsertEvents(BASIS_SEEDED);

    const result = await queryEventPage({ order: "asc" });

    expect(result.total).toBe(BASIS_SEEDED.length);
    expect(ids(result.data)).toHaveLength(BASIS_SEEDED.length);
  });

  it("composes with type, narrowing to the variant subset and to nothing for a disjoint type (C6)", async () => {
    await upsertEvents(BASIS_SEEDED);

    const receipts = await queryEventPage({
      basis: "noRecordedBasis",
      type: "unknownBasisAcquisition",
      order: "asc",
    });
    const inflows = await queryEventPage({
      basis: "noRecordedBasis",
      type: "selfTransferIn",
      order: "asc",
    });
    const acquisitions = await queryEventPage({
      basis: "noRecordedBasis",
      type: "acquisition",
      order: "asc",
    });

    expect(ids(receipts.data)).toEqual([
      "evt_nb_blank",
      "evt_nb_blank_classified",
    ]);
    expect(receipts.total).toBe(2);
    expect(ids(inflows.data)).toEqual([
      "evt_nb_in_pending",
      "evt_nb_in_unpaired",
    ]);
    expect(inflows.total).toBe(2);
    expect(acquisitions.data).toEqual([]);
    expect(acquisitions.total).toBe(0);
  });

  it("composes with sourceId alone and with the half-open date bounds, counting the filtered set (C6)", async () => {
    await upsertEvents(BASIS_SEEDED);

    const alpha = await queryEventPage({
      basis: "noRecordedBasis",
      sourceId: "src_alpha",
      order: "asc",
    });
    const inRange = await queryEventPage({
      basis: "noRecordedBasis",
      from: 101,
      to: 107,
      order: "asc",
    });
    const secondPage = await queryEventPage({
      basis: "noRecordedBasis",
      order: "asc",
      page: 2,
      pageSize: 2,
    });

    expect(ids(alpha.data)).toEqual(["evt_nb_blank", "evt_nb_in_pending"]);
    expect(alpha.total).toBe(2);
    expect(ids(inRange.data)).toEqual([
      "evt_nb_blank_classified",
      "evt_nb_in_pending",
    ]);
    expect(inRange.total).toBe(2);
    expect(ids(secondPage.data)).toEqual([
      "evt_nb_in_pending",
      "evt_nb_in_unpaired",
    ]);
    expect(secondPage.total).toBe(4);
  });

  it("drops a receipt once classified, on the next read (C7)", async () => {
    await upsertEvents(BASIS_SEEDED);
    const blank = BASIS_SEEDED[0] as LedgerEvent;
    const classified = classifyLedgerReceipt(blank, "salary", 1_234, 999);

    expect(classified.type).toBe("acquisition");
    await upsertEvents([classified]);

    const result = await queryEventPage({
      basis: "noRecordedBasis",
      order: "asc",
    });

    expect(ids(result.data)).toEqual([
      "evt_nb_blank_classified",
      "evt_nb_in_pending",
      "evt_nb_in_unpaired",
    ]);
    expect(result.total).toBe(3);
  });

  it("drops an inflow once paired, on the next read (C7)", async () => {
    await upsertEvents(BASIS_SEEDED);

    await upsertEvents([
      {
        ...makeTransferIn("evt_nb_in_pending", 106),
        sourceId: "src_alpha",
        sourceLabel: "Alpha",
        pairingStatus: "paired",
        pairedEventId: "evt_nb_out_pending",
      },
    ]);

    const result = await queryEventPage({
      basis: "noRecordedBasis",
      order: "asc",
    });

    expect(ids(result.data)).toEqual([
      "evt_nb_blank",
      "evt_nb_blank_classified",
      "evt_nb_in_unpaired",
    ]);
    expect(result.total).toBe(3);
  });
});

describe("queryEventPage ids selection", () => {
  it("restricts to the selected ids, a duplicated id matching once, and omitting ids is unfiltered (C1)", async () => {
    await upsertEvents(BASIS_SEEDED);

    const selected = await queryEventPage({
      ids: ["evt_nb_in_unpaired", "evt_nb_blank", "evt_nb_blank"],
      order: "asc",
    });
    const unfiltered = await queryEventPage({ order: "asc" });

    expect(ids(selected.data)).toEqual(["evt_nb_blank", "evt_nb_in_unpaired"]);
    expect(selected.total).toBe(2);
    expect(unfiltered.total).toBe(BASIS_SEEDED.length);
  });

  it("AND-combines ids with the no-recorded-basis filter, counting the intersection over pagination (C2)", async () => {
    await upsertEvents(BASIS_SEEDED);

    const firstPage = await queryEventPage({
      ids: ["evt_nb_blank", "evt_nb_in_pending", "evt_nb_acquisition"],
      basis: "noRecordedBasis",
      order: "asc",
      page: 1,
      pageSize: 1,
    });
    const secondPage = await queryEventPage({
      ids: ["evt_nb_blank", "evt_nb_in_pending", "evt_nb_acquisition"],
      basis: "noRecordedBasis",
      order: "asc",
      page: 2,
      pageSize: 1,
    });

    expect(ids(firstPage.data)).toEqual(["evt_nb_blank"]);
    expect(firstPage.total).toBe(2);
    expect(ids(secondPage.data)).toEqual(["evt_nb_in_pending"]);
    expect(secondPage.total).toBe(2);
  });

  it("matches nothing for a present empty selection, with or without the basis filter (C1)", async () => {
    await upsertEvents(BASIS_SEEDED);

    const empty = await queryEventPage({ ids: [], order: "asc" });
    const emptyWithBasis = await queryEventPage({
      ids: [],
      basis: "noRecordedBasis",
      order: "asc",
    });

    expect(empty.data).toEqual([]);
    expect(empty.total).toBe(0);
    expect(emptyWithBasis.data).toEqual([]);
    expect(emptyWithBasis.total).toBe(0);
  });

  it("does not land a selected origin id that fails the basis predicate, even when it is the whole selection (C3)", async () => {
    await upsertEvents(BASIS_SEEDED);

    const intersection = await queryEventPage({
      ids: [
        "evt_nb_blank",
        "evt_nb_in_dismissed",
        "evt_nb_estimated",
        "evt_nb_zero",
        "evt_nb_in_paired",
      ],
      basis: "noRecordedBasis",
      order: "asc",
    });
    const onlyFailing = await queryEventPage({
      ids: ["evt_nb_in_dismissed", "evt_nb_estimated", "evt_nb_zero"],
      basis: "noRecordedBasis",
      order: "asc",
    });

    expect(ids(intersection.data)).toEqual(["evt_nb_blank"]);
    expect(intersection.total).toBe(1);
    expect(onlyFailing.data).toEqual([]);
    expect(onlyFailing.total).toBe(0);
  });
});

describe("getEvent", () => {
  it("returns the stored event by id and undefined for an unknown id", async () => {
    const stored = makeAcquisition("evt_by_id", 100);
    await upsertEvents([stored]);

    expect(await getEvent("evt_by_id")).toEqual(stored);
    expect(await ledgerRepository.getEvent("evt_by_id")).toEqual(stored);
    expect(await getEvent("evt_missing")).toBeUndefined();
  });

  it("returns undefined for a deleted event", async () => {
    await upsertEvents([makeAcquisition("evt_deleted_by_id", 100)]);
    await ledgerRepository.deleteEvents(
      ["evt_deleted_by_id"],
      1_700_000_000_000,
    );

    expect(await getEvent("evt_deleted_by_id")).toBeUndefined();
    expect(await listEvents()).toHaveLength(0);
  });
});

describe("ledgerRepository", () => {
  it("implements the ledger repository port", async () => {
    await ledgerRepository.upsertEvents([makeAcquisition("evt_port", 100)]);

    expect(ids(await ledgerRepository.listEvents())).toEqual(["evt_port"]);

    expect(await ledgerRepository.listDeletedEvents()).toEqual([]);

    await ledgerRepository.deleteEvents(["evt_port"], 1_700_000_000_000);

    expect(await ledgerRepository.listEvents()).toEqual([]);
    expect(await ledgerRepository.listDeletedEvents()).toEqual([
      {
        id: "evt_port",
        deletedAt: 1_700_000_000_000,
        occurredAt: 100,
        type: "acquisition",
        sats: 1_000,
        sourceLabel: null,
        description: null,
      },
    ]);

    await ledgerRepository.clear();

    expect(await ledgerRepository.listDeletedEvents()).toEqual([]);
  });
});
