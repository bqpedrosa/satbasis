import { afterEach, describe, expect, it, vi } from "vitest";
import { createApp } from "../../app";
import { type Env, env } from "../../lib";
import { createCapturedLogger } from "../../test/captured-logger";
import {
  expectError,
  expectSuccess,
  jsonResponse,
} from "../../test/json-response";
import type { ChainOutspendResponse, ChainTransactionResponse } from "./index";

const ADDRESS = "1A1zP1eP5QGefi2DMPTfTL5SLmv7DivfNa";
const TXID = "4a".repeat(32);
const XPUB =
  "xpub661MyMwAqRbcFkPHucMnrGNzDwb6teAX1RbKQmqtEF8kK3Z7LZ59qafCjB9eCRLiTVG3uxBxgKvRgbubRhqSKXnGGb1aoaqLrpMBDrVxga8";
const DESCRIPTOR =
  "wpkh([d34db33f/84h/0h/0h]xpub6CUGRUonZSQ4TWtTMmzXdrXDtypWKiKrhko4egpiMZbpiaQL2jkwSB1icqYh2cfDfVxdx4df189oLKnC5fSwqPfgyP3hooxujYzAu3fDVmz/0/*)";

const PEER = "203.0.113.11";
const WEB_ORIGIN = "http://localhost:3000";

type TestApp = ReturnType<typeof createApp>;

const setup = (overrides: Partial<Env> = {}) => {
  const captured = createCapturedLogger();
  const application = createApp({
    config: { ...env, CORS_ORIGIN: WEB_ORIGIN, ...overrides },
    appLogger: captured.logger,
  });

  return { application, captured };
};

const bound = (remoteAddress: string) => ({
  incoming: { socket: { remoteAddress } },
});

const request = async (
  application: TestApp,
  path: string,
  options: { headers?: Record<string, string>; remoteAddress?: string } = {},
) =>
  application.request(
    path,
    { headers: options.headers },
    bound(options.remoteAddress ?? PEER),
  );

const stubFetch = (respond: (url: string) => Response) => {
  const fetchMock = vi.fn(async (input: string) => respond(String(input)));
  vi.stubGlobal("fetch", fetchMock);

  return fetchMock;
};

const stubHangingFetch = () => {
  const fetchMock = vi.fn(
    (_input: string, init?: RequestInit) =>
      new Promise<Response>((_resolve, reject) => {
        init?.signal?.addEventListener("abort", () => {
          reject(new DOMException("The operation was aborted.", "AbortError"));
        });
      }),
  );
  vi.stubGlobal("fetch", fetchMock);

  return fetchMock;
};

const codeOf = async (res: Response) => (await expectError(res)).code;

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("GET /api/v1/chain/outspend", () => {
  it("C16 — answers the spending transaction of an outpoint", async () => {
    stubFetch(() =>
      jsonResponse({
        spent: true,
        txid: "spending-txid",
        vin: 1,
        status: {
          confirmed: true,
          block_height: 800_010,
          block_hash: "hash",
          block_time: 1_700_000_060,
        },
      }),
    );
    const { application } = setup();

    const res = await request(
      application,
      `/api/v1/chain/outspend?txid=${TXID}&vout=0`,
    );

    expect(res.status).toBe(200);
    expect(await expectSuccess<ChainOutspendResponse>(res)).toEqual({
      spent: true,
      txid: "spending-txid",
      vin: 1,
      status: {
        block_height: 800_010,
        block_hash: "hash",
        block_time: 1_700_000_060,
      },
    });
  });

  it("C17 — an unspent answer is 200, never a refusal", async () => {
    stubFetch(() => jsonResponse({ spent: false }));
    const { application } = setup();

    const res = await request(
      application,
      `/api/v1/chain/outspend?txid=${TXID}&vout=0`,
    );

    expect(res.status).toBe(200);
    expect(await expectSuccess<ChainOutspendResponse>(res)).toEqual({
      spent: false,
    });
  });

  it.each([
    ["a missing txid", "/api/v1/chain/outspend?vout=0"],
    ["a missing vout", `/api/v1/chain/outspend?txid=${TXID}`],
    ["a short txid", "/api/v1/chain/outspend?txid=abcd&vout=0"],
    ["a negative vout", `/api/v1/chain/outspend?txid=${TXID}&vout=-1`],
    [
      "an address where the txid belongs",
      `/api/v1/chain/outspend?txid=${ADDRESS}&vout=0`,
    ],
    [
      "a descriptor where the txid belongs",
      `/api/v1/chain/outspend?txid=${encodeURIComponent(DESCRIPTOR)}&vout=0`,
    ],
    [
      "an xpub where the txid belongs",
      `/api/v1/chain/outspend?txid=${XPUB}&vout=0`,
    ],
    [
      "an upstream parameter",
      `/api/v1/chain/outspend?txid=${TXID}&vout=0&upstream=https%3A%2F%2Fevil.test`,
    ],
  ])("C18 — refuses %s before any outbound request", async (_label, path) => {
    const fetchMock = stubFetch(() => jsonResponse({ spent: false }));
    const { application } = setup();

    const res = await request(application, path);

    expect(res.status).toBe(400);
    expect(await codeOf(res)).toBe("VALIDATION_ERROR");
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("C17 — maps a 4xx that is not a cap to the upstream error", async () => {
    stubFetch(() => new Response("bad request", { status: 400 }));
    const { application } = setup();

    const res = await request(
      application,
      `/api/v1/chain/outspend?txid=${TXID}&vout=0`,
    );

    expect(res.status).toBe(502);
    expect(await codeOf(res)).toBe("CHAIN_UPSTREAM_ERROR");
  });

  it("C16 — refuses an unreadable answer rather than reading it as unspent", async () => {
    stubFetch(() => jsonResponse({ txid: "spending-txid" }));
    const { application } = setup();

    const res = await request(
      application,
      `/api/v1/chain/outspend?txid=${TXID}&vout=0`,
    );

    expect(res.status).toBe(502);
    expect(await codeOf(res)).toBe("CHAIN_UPSTREAM_INVALID_PAYLOAD");
  });

  it("C19 — keeps the txid out of the completion line", async () => {
    stubFetch(() => jsonResponse({ spent: false }));
    const { application, captured } = setup();

    await request(application, `/api/v1/chain/outspend?txid=${TXID}&vout=0`);

    expect(captured.text()).not.toContain(TXID);
    expect(captured.text()).not.toContain("/outspend");
    expect(captured.text()).not.toContain("vout");
  });
});

describe("GET /api/v1/chain/transaction", () => {
  it("C16 — answers the transaction's fee", async () => {
    stubFetch(() =>
      jsonResponse({
        txid: TXID,
        fee: 1_000,
        status: {
          confirmed: true,
          block_height: 800_010,
          block_hash: "hash",
          block_time: 1_700_000_060,
        },
      }),
    );
    const { application } = setup();

    const res = await request(
      application,
      `/api/v1/chain/transaction?txid=${TXID}`,
    );

    expect(res.status).toBe(200);
    expect(await expectSuccess<ChainTransactionResponse>(res)).toEqual({
      txid: TXID,
      fee: 1_000,
      status: {
        block_height: 800_010,
        block_hash: "hash",
        block_time: 1_700_000_060,
      },
    });
  });

  it("C17 — maps the upstream's 404 to its own code", async () => {
    stubFetch(() => new Response("Transaction not found", { status: 404 }));
    const { application } = setup();

    const res = await request(
      application,
      `/api/v1/chain/transaction?txid=${TXID}`,
    );

    expect(res.status).toBe(502);
    expect(await codeOf(res)).toBe("CHAIN_TRANSACTION_NOT_FOUND");
  });

  it("C17 — maps any other 4xx to the upstream error, not a cap", async () => {
    stubFetch(() => new Response("bad request", { status: 400 }));
    const { application } = setup();

    const res = await request(
      application,
      `/api/v1/chain/transaction?txid=${TXID}`,
    );

    expect(res.status).toBe(502);
    expect(await codeOf(res)).toBe("CHAIN_UPSTREAM_ERROR");
  });

  it("C17 — keeps a 429 the relay's own rate limit with the configured wait", async () => {
    stubFetch(() => new Response("429 Too Many Requests", { status: 429 }));
    const { application } = setup({ CHAIN_UPSTREAM_RETRY_AFTER_MS: 2_500 });

    const res = await request(
      application,
      `/api/v1/chain/transaction?txid=${TXID}`,
    );

    expect(res.status).toBe(429);
    const refusal = await expectError(res);
    expect(refusal.code).toBe("CHAIN_RATE_LIMITED");
    expect(refusal.details).toEqual({ retryAfterMs: 2_500 });
  });

  it("C17 — keeps a timeout as its own code", async () => {
    stubHangingFetch();
    const { application } = setup({ CHAIN_UPSTREAM_TIMEOUT_MS: 5 });

    const res = await request(
      application,
      `/api/v1/chain/transaction?txid=${TXID}`,
    );

    expect(res.status).toBe(504);
    expect(await codeOf(res)).toBe("CHAIN_UPSTREAM_TIMEOUT");
  });

  it.each([
    ["a missing txid", "/api/v1/chain/transaction"],
    ["a short txid", "/api/v1/chain/transaction?txid=abcd"],
    [
      "an address where the txid belongs",
      `/api/v1/chain/transaction?txid=${ADDRESS}`,
    ],
    [
      "a descriptor where the txid belongs",
      `/api/v1/chain/transaction?txid=${encodeURIComponent(DESCRIPTOR)}`,
    ],
    [
      "an xpub where the txid belongs",
      `/api/v1/chain/transaction?txid=${XPUB}`,
    ],
    [
      "an upstream parameter",
      `/api/v1/chain/transaction?txid=${TXID}&host=https%3A%2F%2Fevil.test`,
    ],
  ])("C18 — refuses %s before any outbound request", async (_label, path) => {
    const fetchMock = stubFetch(() => jsonResponse({}));
    const { application } = setup();

    const res = await request(application, path);

    expect(res.status).toBe(400);
    expect(await codeOf(res)).toBe("VALIDATION_ERROR");
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("C18 — sits behind the origin guard", async () => {
    const fetchMock = stubFetch(() => jsonResponse({}));
    const { application } = setup();

    const res = await request(
      application,
      `/api/v1/chain/transaction?txid=${TXID}`,
      { headers: { origin: "https://foreign.test" } },
    );

    expect(res.status).toBe(403);
    expect(await codeOf(res)).toBe("CHAIN_ORIGIN_FORBIDDEN");
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("C18 — sits behind the allowlist", async () => {
    const fetchMock = stubFetch(() => jsonResponse({}));
    const { application } = setup({
      CHAIN_UPSTREAM_BASE_URL: "https://blockstream.info",
    });

    const res = await request(
      application,
      `/api/v1/chain/transaction?txid=${TXID}`,
    );

    expect(res.status).toBe(502);
    expect(await codeOf(res)).toBe("CHAIN_UPSTREAM_NOT_ALLOWED");
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("C18 — sits behind the per-client rate limit", async () => {
    stubFetch(() => jsonResponse({}));
    const { application } = setup({ CHAIN_RATE_LIMIT_BUDGET: 1 });
    const path = `/api/v1/chain/transaction?txid=${TXID}`;

    expect((await request(application, path)).status).not.toBe(429);
    const refused = await request(application, path);

    expect(refused.status).toBe(429);
    expect(await codeOf(refused)).toBe("CHAIN_RATE_LIMITED");
  });

  it("C19 — keeps the txid and the path out of its log lines", async () => {
    stubFetch(() => new Response("Transaction not found", { status: 404 }));
    const { application, captured } = setup();

    await request(application, `/api/v1/chain/transaction?txid=${TXID}`);

    expect(captured.text()).not.toContain(TXID);
    expect(captured.text()).not.toContain("/transaction");
  });
});
