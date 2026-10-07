import { isTransfer, type TransferEvent } from "@zk-sats/core";
import { describe, expect, it } from "vitest";
import { app } from "../../app";
import { expectError, expectSuccess } from "../../test/json-response";
import type { LedgerEventResponse, LedgerEventsResponse } from ".";

const transferAt = (
  events: LedgerEventResponse[],
  id: string,
): TransferEvent | null => {
  const event = events.find((candidate) => candidate.id === id);

  return event !== undefined && isTransfer(event) ? event : null;
};

const jsonRequest = (method: string, body?: unknown): RequestInit => ({
  method,
  headers: { "content-type": "application/json" },
  body: body === undefined ? undefined : JSON.stringify(body),
});

describe("GET /api/v1/ledger/events", () => {
  it("returns a cursor page ordered newest first", async () => {
    const res = await app.request("/api/v1/ledger/events");

    expect(res.status).toBe(200);
    const page = await expectSuccess<LedgerEventsResponse>(res);
    expect(page.data).toHaveLength(20);
    expect(page.pagination.hasNextPage).toBe(true);
    expect(page.pagination.nextCursor).toBe("19");
    expect(page.pagination.prevCursor).toBeNull();

    const timestamps = page.data.map((event) => event.occurredAt);
    expect([...timestamps].sort((a, b) => b - a)).toEqual(timestamps);
  });

  it("continues from the cursor without repeating rows", async () => {
    const res = await app.request("/api/v1/ledger/events?cursor=19");

    const page = await expectSuccess<LedgerEventsResponse>(res);
    expect(page.data).toHaveLength(10);
    expect(page.pagination.hasNextPage).toBe(false);
    expect(page.pagination.nextCursor).toBeNull();
    expect(page.pagination.prevCursor).toBe("20");
  });

  it("orders oldest first when asked", async () => {
    const res = await app.request("/api/v1/ledger/events?order=asc");

    const page = await expectSuccess<LedgerEventsResponse>(res);
    const timestamps = page.data.map((event) => event.occurredAt);
    expect([...timestamps].sort((a, b) => a - b)).toEqual(timestamps);
    expect(page.data[0]?.id).toBe("evt_buy_24");
  });

  it("rejects an unknown sort order", async () => {
    const res = await app.request("/api/v1/ledger/events?order=sideways");

    expect(res.status).toBe(400);
  });

  it("filters by ledger taxonomy", async () => {
    const res = await app.request("/api/v1/ledger/events?type=disposal");

    const page = await expectSuccess<LedgerEventsResponse>(res);
    expect(page.data).toHaveLength(1);
    expect(page.data[0]?.type).toBe("disposal");
  });

  it("rejects a type outside the taxonomy", async () => {
    const res = await app.request("/api/v1/ledger/events?type=bitcoinPurchase");

    expect(res.status).toBe(400);
    expect((await expectError(res)).code).toBe("VALIDATION_ERROR");
  });

  it("rejects a limit above the cap", async () => {
    const res = await app.request("/api/v1/ledger/events?limit=101");

    expect(res.status).toBe(400);
  });
});

describe("POST /api/v1/ledger/events/:id/pair", () => {
  it("links a transfer out to its counterpart", async () => {
    const res = await app.request(
      "/api/v1/ledger/events/evt_transfer_out_unpaired/pair",
      jsonRequest("POST", { counterpartId: "evt_transfer_in_unpaired" }),
    );

    expect(res.status).toBe(200);
    const events = await expectSuccess<LedgerEventResponse[]>(res);
    expect(transferAt(events, "evt_transfer_out_unpaired")?.pairedEventId).toBe(
      "evt_transfer_in_unpaired",
    );
    expect(transferAt(events, "evt_transfer_in_unpaired")?.pairedEventId).toBe(
      "evt_transfer_out_unpaired",
    );
  });

  it("is a 404 for an unknown event", async () => {
    const res = await app.request(
      "/api/v1/ledger/events/evt_missing/pair",
      jsonRequest("POST", { counterpartId: "evt_transfer_in_unpaired" }),
    );

    expect(res.status).toBe(404);
    expect((await expectError(res)).code).toBe("LEDGER_EVENT_NOT_FOUND");
  });

  it("rejects a pairing payload without a counterpart", async () => {
    const res = await app.request(
      "/api/v1/ledger/events/evt_transfer_out_unpaired/pair",
      jsonRequest("POST", {}),
    );

    expect(res.status).toBe(400);
  });
});

describe("DELETE /api/v1/ledger/events/:id/pair", () => {
  it("breaks an existing pair", async () => {
    const res = await app.request(
      "/api/v1/ledger/events/evt_transfer_out_paired/pair",
      { method: "DELETE" },
    );

    expect(res.status).toBe(200);
    const events = await expectSuccess<LedgerEventResponse[]>(res);
    expect(
      transferAt(events, "evt_transfer_out_paired")?.pairedEventId,
    ).toBeNull();
    expect(
      transferAt(events, "evt_transfer_in_paired")?.pairedEventId,
    ).toBeNull();
  });
});

describe("PATCH /api/v1/ledger/events/:id/classification", () => {
  it("promotes an unknown receipt to an acquisition with a basis", async () => {
    const res = await app.request(
      "/api/v1/ledger/events/evt_receipt_unknown/classification",
      jsonRequest("PATCH", { classification: "mining", basisMinor: 12_345 }),
    );

    expect(res.status).toBe(200);
    const event = await expectSuccess<LedgerEventResponse>(res);
    expect(event.type).toBe("acquisition");
    expect(event.type === "acquisition" && event.classification).toBe("mining");
    expect(event.type === "acquisition" && event.basisProvenance).toBe("user");
    expect(event.type === "acquisition" && event.amountMinor).toBe(12_345);
  });

  it("rejects a classification outside the known set", async () => {
    const res = await app.request(
      "/api/v1/ledger/events/evt_receipt_unknown/classification",
      jsonRequest("PATCH", { classification: "airdrop", basisMinor: 1 }),
    );

    expect(res.status).toBe(400);
  });
});

describe("ledger response shape", () => {
  it("marks an unclassified receipt with unknown provenance", async () => {
    const res = await app.request(
      "/api/v1/ledger/events?type=unknownBasisAcquisition",
    );

    const page = await expectSuccess<LedgerEventsResponse>(res);
    expect(page.data).toHaveLength(1);
    const receipt = page.data[0];
    expect(receipt?.type).toBe("unknownBasisAcquisition");
    expect(
      receipt?.type === "unknownBasisAcquisition" && receipt.basisProvenance,
    ).toBe("unknown");
    expect(
      receipt?.type === "unknownBasisAcquisition" && receipt.classification,
    ).toBeNull();
  });
});
