import "fake-indexeddb/auto";
import type {
  AcquisitionEvent,
  DisposalEvent,
  LedgerEvent,
  LedgerEventQuery,
} from "@zk-sats/core";
import { beforeEach, describe, expect, it } from "vitest";
import { db } from "./client";
import {
  clear,
  countEvents,
  ledgerRepository,
  listEvents,
  queryEvents,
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

const ACQUISITIONS = Array.from({ length: 7 }, (_, index) =>
  makeAcquisition(`evt_a${index}`, 100 + index),
);
const DISPOSALS = Array.from({ length: 5 }, (_, index) =>
  makeDisposal(`evt_d${index}`, 200 + index),
);
const SEEDED = [...ACQUISITIONS, ...DISPOSALS];

const ids = (events: readonly LedgerEvent[]): string[] =>
  events.map((event) => event.id);

const expectedIds = (
  type: LedgerEventQuery["type"],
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

const walkForward = async (
  query: LedgerEventQuery,
  limit: number,
): Promise<string[]> => {
  const collected: string[] = [];
  let cursor: string | null = null;

  for (let page = 0; page < SEEDED.length + 1; page += 1) {
    const result = await queryEvents({
      ...query,
      cursor,
      limit,
      direction: "forward",
    });
    collected.push(...ids(result.data));

    if (result.pagination.nextCursor === null) {
      break;
    }

    cursor = result.pagination.nextCursor;
  }

  return collected;
};

const walkBackward = async (
  query: LedgerEventQuery,
  limit: number,
): Promise<string[]> => {
  const collected: string[] = [];
  let cursor: string | null = null;

  for (let page = 0; page < SEEDED.length + 1; page += 1) {
    const result = await queryEvents({
      ...query,
      cursor,
      limit,
      direction: "backward",
    });
    collected.unshift(...ids(result.data));

    if (result.pagination.prevCursor === null) {
      break;
    }

    cursor = result.pagination.prevCursor;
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
      page: ids((await queryEvents({ limit: 100 })).data),
    };

    await db["deleted-events"].bulkPut([
      { id: "evt_gone", deletedAt: 1_700_000_000_000 },
    ]);

    expect({
      list: ids(await listEvents()).sort(),
      count: await countEvents(),
      page: ids((await queryEvents({ limit: 100 })).data),
    }).toEqual(before);
    expect(await db["deleted-events"].toArray()).toEqual([
      { id: "evt_gone", deletedAt: 1_700_000_000_000 },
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

describe("queryEvents", () => {
  it("filters by type, orders by occurredAt, and limits the page", async () => {
    await upsertEvents(SEEDED);

    const result = await queryEvents({
      type: "acquisition",
      order: "asc",
      limit: 2,
    });

    expect(ids(result.data)).toEqual(
      expectedIds("acquisition", "asc").slice(0, 2),
    );
    expect(result.pagination.hasNextPage).toBe(true);
  });

  it("orders by occurredAt descending with id as the tie-break", async () => {
    await upsertEvents([
      makeAcquisition("evt_b", 100),
      makeAcquisition("evt_a", 100),
    ]);

    const descending = await queryEvents({ order: "desc" });

    expect(ids(descending.data)).toEqual(["evt_b", "evt_a"]);
  });

  it("orders by id ascending for equal occurredAt when ascending", async () => {
    await upsertEvents([
      makeAcquisition("evt_b", 100),
      makeAcquisition("evt_a", 100),
    ]);

    const ascending = await queryEvents({ order: "asc" });

    expect(ids(ascending.data)).toEqual(["evt_a", "evt_b"]);
  });

  it("shapes the page as the cursor envelope", async () => {
    await upsertEvents(SEEDED);

    const result = await queryEvents({ order: "asc", limit: 3 });

    expect(Object.keys(result.pagination).sort()).toEqual([
      "hasNextPage",
      "nextCursor",
      "prevCursor",
    ]);
    expect(result.data).toHaveLength(3);
    expect(result.pagination.prevCursor).toBeNull();
    expect(result.pagination.nextCursor).not.toBeNull();
  });

  it("encodes the occurredAt and id of the page edge in the cursor, not a page index", async () => {
    await upsertEvents(SEEDED);

    const result = await queryEvents({ order: "asc", limit: 3 });
    const last = result.data[result.data.length - 1];
    const nextCursor = result.pagination.nextCursor ?? "";

    expect(JSON.parse(atob(nextCursor))).toEqual([last?.occurredAt, last?.id]);
    expect(nextCursor).not.toMatch(/^\d+$/);
  });

  it("rejects a cursor that does not encode an occurredAt and id", async () => {
    await upsertEvents(SEEDED);

    await expect(
      queryEvents({ cursor: btoa(JSON.stringify(["not", "valid"])) }),
    ).rejects.toThrow();
  });

  for (const order of ["asc", "desc"] as const) {
    for (const type of [undefined, "acquisition"] as const) {
      it(`pages forward and back over every event in ${order} order (${type ?? "all"} types)`, async () => {
        await upsertEvents(SEEDED);

        const query = { order, type };
        const forward = await walkForward(query, 3);
        const backward = await walkBackward(query, 3);
        const expected = expectedIds(type, order);

        expect(forward).toEqual(expected);
        expect(backward).toEqual(expected);
        expect(new Set(forward).size).toBe(expected.length);
      });
    }
  }

  it("round-trips a page through the previous cursor", async () => {
    await upsertEvents(SEEDED);

    const first = await queryEvents({ order: "desc", limit: 3 });
    const second = await queryEvents({
      order: "desc",
      limit: 3,
      cursor: first.pagination.nextCursor,
    });
    const returned = await queryEvents({
      order: "desc",
      limit: 3,
      direction: "backward",
      cursor: second.pagination.prevCursor,
    });

    expect(ids(returned.data)).toEqual(ids(first.data));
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
      { id: "evt_port", deletedAt: 1_700_000_000_000 },
    ]);

    await ledgerRepository.clear();

    expect(await ledgerRepository.listDeletedEvents()).toEqual([]);
  });
});
