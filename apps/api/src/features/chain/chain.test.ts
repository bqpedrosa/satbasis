import { afterEach, describe, expect, it, vi } from "vitest";
import { createApp } from "../../app";
import { type Env, env } from "../../lib";
import {
  completedClientIds,
  completedEntries,
  createCapturedLogger,
} from "../../test/captured-logger";
import {
  expectError,
  expectSuccess,
  jsonResponse,
} from "../../test/json-response";
import {
  stubRejectedFetch,
  transportFailure,
} from "../../test/transport-failure";
import type { ChainHistoryResponse, ChainUtxosResponse } from "./index";

const ADDRESS = "1A1zP1eP5QGefi2DMPTfTL5SLmv7DivfNa";
const P2SH_ADDRESS = "37VucYSaXLCAsxYyAPfbSi9eh4iEcbShgf";
const OTHER_ADDRESS = "bc1qw508d6qejxtdg4y5r3zarvary0c5xw7kv8f3t4";
const TAPROOT_ADDRESS =
  "bc1p5cyxnuxmeuwuvkwfem96lqzszd02n6xdcjrs20cac6yqjjwudpxqkedrcr";
const TXID = "4a5e1e4baab89f3a32518a88c31bc87f618f76673e2cc77ab2127b7afdeda33b";
const XPUB =
  "xpub661MyMwAqRbcFkPHucMnrGNzDwb6teAX1RbKQmqtEF8kK3Z7LZ59qafCjB9eCRLiTVG3uxBxgKvRgbubRhqSKXnGGb1aoaqLrpMBDrVxga8";
const DESCRIPTOR =
  "wpkh([d34db33f/84h/0h/0h]xpub6CUGRUonZSQ4TWtTMmzXdrXDtypWKiKrhko4egpiMZbpiaQL2jkwSB1icqYh2cfDfVxdx4df189oLKnC5fSwqPfgyP3hooxujYzAu3fDVmz/0/*)";

const PEER = "203.0.113.9";
const OTHER_PEER = "203.0.113.10";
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

const stubHangingFetch = (
  rejection: unknown = new DOMException(
    "The operation was aborted.",
    "AbortError",
  ),
) => {
  const fetchMock = vi.fn(
    (_input: string, init?: RequestInit) =>
      new Promise<Response>((_resolve, reject) => {
        init?.signal?.addEventListener("abort", () => {
          reject(rejection);
        });
      }),
  );
  vi.stubGlobal("fetch", fetchMock);

  return fetchMock;
};

const codeOf = async (res: Response) => (await expectError(res)).code;

const expectRefusalWithoutOutboundCall = async (path: string) => {
  const fetchMock = stubFetch(() => jsonResponse([]));
  const { application } = setup();

  const res = await request(application, path);

  expect(res.status).toBe(400);
  expect(await codeOf(res)).toBe("VALIDATION_ERROR");
  expect(fetchMock).not.toHaveBeenCalled();
};

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("GET /api/v1/chain/utxos", () => {
  it("returns the upstream's unspent outputs with explicit nulls when unconfirmed", async () => {
    const fetchMock = stubFetch(() =>
      jsonResponse([
        {
          txid: "confirmed-txid",
          vout: 0,
          value: 150_000,
          status: {
            confirmed: true,
            block_height: 800_000,
            block_hash: "confirmed-block-hash",
            block_time: 1_700_000_000,
          },
        },
        {
          txid: "pending-txid",
          vout: 2,
          value: 5_000,
          status: { confirmed: false },
        },
      ]),
    );
    const { application, captured } = setup();

    const res = await request(
      application,
      `/api/v1/chain/utxos?address=${ADDRESS}`,
    );

    expect(res.status).toBe(200);
    expect(await expectSuccess<ChainUtxosResponse>(res)).toEqual([
      {
        txid: "confirmed-txid",
        vout: 0,
        value: 150_000,
        status: {
          block_height: 800_000,
          block_hash: "confirmed-block-hash",
          block_time: 1_700_000_000,
        },
      },
      {
        txid: "pending-txid",
        vout: 2,
        value: 5_000,
        status: { block_height: null, block_hash: null, block_time: null },
      },
    ]);
    expect(fetchMock).toHaveBeenCalledWith(
      `https://mempool.space/api/address/${ADDRESS}/utxo`,
      expect.objectContaining({ signal: expect.anything() }),
    );
    expect(captured.entries()).toHaveLength(1);
    const [entry] = completedEntries(captured);
    expect(entry?.status).toBe(200);
    expect(entry?.clientId).toMatch(/^[0-9a-f]{64}$/);
  });

  it("returns an empty list when the address has no unspent outputs", async () => {
    stubFetch(() => jsonResponse([]));
    const { application } = setup();

    const res = await request(
      application,
      `/api/v1/chain/utxos?address=${ADDRESS}`,
    );

    expect(res.status).toBe(200);
    expect(await expectSuccess<ChainUtxosResponse>(res)).toEqual([]);
  });

  it("accepts a P2SH-P2WPKH base58 address and queries it upstream", async () => {
    const fetchMock = stubFetch(() => jsonResponse([]));
    const { application } = setup();

    const res = await request(
      application,
      `/api/v1/chain/utxos?address=${P2SH_ADDRESS}`,
    );

    expect(res.status).toBe(200);
    expect(await expectSuccess<ChainUtxosResponse>(res)).toEqual([]);
    expect(fetchMock).toHaveBeenCalledWith(
      `https://mempool.space/api/address/${P2SH_ADDRESS}/utxo`,
      expect.objectContaining({ signal: expect.anything() }),
    );
  });

  it("accepts a taproot bech32m address and queries it upstream", async () => {
    const fetchMock = stubFetch(() => jsonResponse([]));
    const { application } = setup();

    const res = await request(
      application,
      `/api/v1/chain/utxos?address=${TAPROOT_ADDRESS}`,
    );

    expect(res.status).toBe(200);
    expect(await expectSuccess<ChainUtxosResponse>(res)).toEqual([]);
    expect(fetchMock).toHaveBeenCalledWith(
      `https://mempool.space/api/address/${TAPROOT_ADDRESS}/utxo`,
      expect.objectContaining({ signal: expect.anything() }),
    );
  });

  it("answers a second identical request from the upstream rather than a cache", async () => {
    const fetchMock = stubFetch(() => jsonResponse([]));
    const { application } = setup();
    const path = `/api/v1/chain/utxos?address=${ADDRESS}`;

    await request(application, path);
    await request(application, path);

    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it.each([
    ["a missing address", "/api/v1/chain/utxos"],
    ["an empty address", "/api/v1/chain/utxos?address="],
    [
      "a multi-valued address",
      `/api/v1/chain/utxos?address=${ADDRESS}&address=${OTHER_ADDRESS}`,
    ],
    ["a percent-broken address", "/api/v1/chain/utxos?address=%E0%A4%A"],
    ["a txid", `/api/v1/chain/utxos?address=${TXID}`],
    ["an xpub", `/api/v1/chain/utxos?address=${XPUB}`],
    [
      "a descriptor",
      `/api/v1/chain/utxos?address=${encodeURIComponent(DESCRIPTOR)}`,
    ],
    [
      "an address with a trailing segment",
      `/api/v1/chain/utxos?address=${ADDRESS}%3Cscript%3E`,
    ],
    [
      "a bech32 address with a trailing segment",
      `/api/v1/chain/utxos?address=${OTHER_ADDRESS}%3Cscript%3E`,
    ],
  ])("refuses %s before any outbound request", async (_label, path) => {
    await expectRefusalWithoutOutboundCall(path);
  });

  it.each(["upstream", "host", "baseUrl"])(
    "refuses a request that names an upstream through %s",
    async (parameter) => {
      await expectRefusalWithoutOutboundCall(
        `/api/v1/chain/utxos?address=${ADDRESS}&${parameter}=https%3A%2F%2Fevil.test`,
      );
    },
  );

  it("surfaces an unspent-output cap refusal as its own code", async () => {
    const fetchMock = stubFetch(
      () =>
        new Response(
          "Too many unspent transaction outputs (>500). Contact support to raise limits.",
          { status: 400 },
        ),
    );
    const { application } = setup();

    const res = await request(
      application,
      `/api/v1/chain/utxos?address=${ADDRESS}`,
    );

    expect(res.status).toBe(502);
    expect(await codeOf(res)).toBe("CHAIN_UTXO_LIMIT_EXCEEDED");
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("surfaces an upstream 5xx as its own code without retrying", async () => {
    const fetchMock = stubFetch(() => jsonResponse({}, 503));
    const { application } = setup();

    const res = await request(
      application,
      `/api/v1/chain/utxos?address=${ADDRESS}`,
    );

    expect(res.status).toBe(502);
    expect(await codeOf(res)).toBe("CHAIN_UPSTREAM_ERROR");
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("surfaces a throttled upstream as the relay's own rate limit with the configured wait", async () => {
    const fetchMock = stubFetch(
      () => new Response("429 Too Many Requests", { status: 429 }),
    );
    const { application } = setup({ CHAIN_UPSTREAM_RETRY_AFTER_MS: 3_000 });

    const res = await request(
      application,
      `/api/v1/chain/utxos?address=${ADDRESS}`,
    );

    expect(res.status).toBe(429);
    const refusal = await expectError(res);
    expect(refusal.code).toBe("CHAIN_RATE_LIMITED");
    expect(refusal.details).toEqual({ retryAfterMs: 3_000 });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("surfaces a timeout as a gateway timeout", async () => {
    stubHangingFetch();
    const { application } = setup({ CHAIN_UPSTREAM_TIMEOUT_MS: 5 });

    const res = await request(
      application,
      `/api/v1/chain/utxos?address=${ADDRESS}`,
    );

    expect(res.status).toBe(504);
    expect(await codeOf(res)).toBe("CHAIN_UPSTREAM_TIMEOUT");
  });

  it("C3 — keeps a fired timeout a timeout when the rejection reads as a transport failure", async () => {
    stubHangingFetch(transportFailure());
    const { application } = setup({ CHAIN_UPSTREAM_TIMEOUT_MS: 5 });

    const res = await request(
      application,
      `/api/v1/chain/utxos?address=${ADDRESS}`,
    );

    expect(res.status).toBe(504);
    expect(await codeOf(res)).toBe("CHAIN_UPSTREAM_TIMEOUT");
  });

  it("surfaces an unparseable payload as the invalid-payload code", async () => {
    stubFetch(() =>
      jsonResponse([
        {
          txid: "txid",
          vout: 0,
          value: "150000",
          status: { confirmed: false },
        },
      ]),
    );
    const { application } = setup();

    const res = await request(
      application,
      `/api/v1/chain/utxos?address=${ADDRESS}`,
    );

    expect(res.status).toBe(502);
    expect(await codeOf(res)).toBe("CHAIN_UPSTREAM_INVALID_PAYLOAD");
  });

  it("C1 — answers a rejected request as the unreachable code", async () => {
    const fetchMock = stubRejectedFetch();
    const { application } = setup();

    const res = await request(
      application,
      `/api/v1/chain/utxos?address=${ADDRESS}`,
    );

    expect(res.status).toBe(502);
    expect(await codeOf(res)).toBe("CHAIN_UPSTREAM_UNREACHABLE");
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("C5 — keeps the address and the host out of an unreachable refusal", async () => {
    stubRejectedFetch();
    const { application } = setup();

    const res = await request(
      application,
      `/api/v1/chain/utxos?address=${ADDRESS}`,
    );
    const refusal = await expectError(res);
    const body = JSON.stringify(refusal);

    expect(body).not.toContain(ADDRESS);
    expect(body).not.toContain("mempool.space");
    expect(body).not.toContain("ENOTFOUND");
    expect(body).not.toContain("fetch failed");
    expect(refusal.details).toBeUndefined();
  });
});

describe("GET /api/v1/chain/history", () => {
  const HISTORY_TXID = "4c".repeat(32);

  const upstreamPage = () => [
    {
      txid: HISTORY_TXID,
      status: {
        confirmed: true,
        block_height: 800_000,
        block_hash: "hash",
        block_time: 1_700_000_000,
      },
      vin: [{ txid: "4d".repeat(32), vout: 0, is_coinbase: false }],
      vout: [{ scriptpubkey_address: ADDRESS, value: 150_000 }],
    },
  ];

  const relayTransaction = () => ({
    txid: HISTORY_TXID,
    status: {
      block_height: 800_000,
      block_hash: "hash",
      block_time: 1_700_000_000,
    },
    vin: [{ txid: "4d".repeat(32), vout: 0 }],
    vout: [{ n: 0, value: 150_000, scriptpubkey_address: ADDRESS }],
  });

  const firstPageOnly = () =>
    stubFetch((url) =>
      url.endsWith("/txs") ? jsonResponse(upstreamPage()) : jsonResponse([]),
    );

  it("C3, C5 — answers the address's page inside §4.3's envelope", async () => {
    const fetchMock = firstPageOnly();
    const { application } = setup();

    const res = await request(
      application,
      `/api/v1/chain/history?address=${ADDRESS}`,
    );

    expect(res.status).toBe(200);
    expect(await expectSuccess<ChainHistoryResponse>(res)).toEqual({
      data: [relayTransaction()],
      pagination: { nextCursor: null, prevCursor: null, hasNextPage: false },
    });
    expect(fetchMock).toHaveBeenCalledWith(
      `https://mempool.space/api/address/${ADDRESS}/txs`,
      expect.anything(),
    );
  });

  it("C6 — answers 'more' at the configured page bound without reading past it", async () => {
    const fetchMock = firstPageOnly();
    const { application } = setup({ CHAIN_HISTORY_PAGE_BOUND: 1 });

    const res = await request(
      application,
      `/api/v1/chain/history?address=${ADDRESS}`,
    );

    expect(res.status).toBe(200);
    expect(await expectSuccess<ChainHistoryResponse>(res)).toEqual({
      data: [relayTransaction()],
      pagination: {
        nextCursor: HISTORY_TXID,
        prevCursor: null,
        hasNextPage: true,
      },
    });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("C3, C4, C7 — asks the chain route from the cursor and echoes it as prevCursor", async () => {
    const fetchMock = stubFetch(() => jsonResponse([]));
    const { application } = setup();

    const res = await request(
      application,
      `/api/v1/chain/history?address=${ADDRESS}&cursor=${HISTORY_TXID}`,
    );

    expect(res.status).toBe(200);
    expect(await expectSuccess<ChainHistoryResponse>(res)).toEqual({
      data: [],
      pagination: {
        nextCursor: null,
        prevCursor: HISTORY_TXID,
        hasNextPage: false,
      },
    });
    expect(fetchMock).toHaveBeenCalledWith(
      `https://mempool.space/api/address/${ADDRESS}/txs/chain/${HISTORY_TXID}`,
      expect.anything(),
    );
    expect(JSON.stringify(fetchMock.mock.calls)).not.toContain("after_txid");
  });

  it.each([
    ["a cursor that is not a txid", "not-a-txid"],
    ["an address set", `${ADDRESS},${OTHER_ADDRESS}`],
  ])("C3 — refuses %s before any outbound request", async (_label, cursor) => {
    await expectRefusalWithoutOutboundCall(
      `/api/v1/chain/history?address=${ADDRESS}&cursor=${cursor}`,
    );
  });

  it.each(["afterTxid", "upstream", "host", "baseUrl", "descriptor", "txid"])(
    "C3, C8 — refuses an extra %s parameter before any outbound request",
    async (parameter) => {
      await expectRefusalWithoutOutboundCall(
        `/api/v1/chain/history?address=${ADDRESS}&${parameter}=x`,
      );
    },
  );

  it("surfaces a history cap refusal as a code distinct from the utxo cap", async () => {
    stubFetch(() => new Response("history page too deep", { status: 400 }));
    const { application } = setup();

    const res = await request(
      application,
      `/api/v1/chain/history?address=${ADDRESS}`,
    );

    expect(res.status).toBe(502);
    expect(await codeOf(res)).toBe("CHAIN_HISTORY_LIMIT_EXCEEDED");
  });

  it("C10 — ends at the attempt cap and answers no usable wait", async () => {
    const fetchMock = stubFetch(
      () => new Response("429 Too Many Requests", { status: 429 }),
    );
    const { application } = setup({ CHAIN_UPSTREAM_RETRY_AFTER_MS: 1 });

    const res = await request(
      application,
      `/api/v1/chain/history?address=${ADDRESS}`,
    );

    expect(res.status).toBe(429);
    const refusal = await expectError(res);
    expect(refusal.code).toBe("CHAIN_RATE_LIMITED");
    expect(refusal.details).toBeUndefined();
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });

  it("C5 — surfaces a wrong-shaped page as the invalid-payload code", async () => {
    stubFetch(() => jsonResponse([{ txid: "a" }]));
    const { application } = setup();

    const res = await request(
      application,
      `/api/v1/chain/history?address=${ADDRESS}`,
    );

    expect(res.status).toBe(502);
    expect(await codeOf(res)).toBe("CHAIN_UPSTREAM_INVALID_PAYLOAD");
  });

  it("refuses a descriptor on the history route too", async () => {
    const fetchMock = stubFetch(() => jsonResponse([]));
    const { application } = setup();

    const res = await request(
      application,
      `/api/v1/chain/history?address=${encodeURIComponent(DESCRIPTOR)}`,
    );

    expect(res.status).toBe(400);
    expect(await codeOf(res)).toBe("VALIDATION_ERROR");
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

describe("GET /api/v1/chain/tip", () => {
  it("returns the tip height", async () => {
    stubFetch(() => new Response("972230", { status: 200 }));
    const { application } = setup();

    const res = await request(application, "/api/v1/chain/tip");

    expect(res.status).toBe(200);
    expect(await expectSuccess<{ height: number }>(res)).toEqual({
      height: 972_230,
    });
  });

  it("refuses a request that names an upstream", async () => {
    const fetchMock = stubFetch(() => new Response("972230"));
    const { application } = setup();

    const res = await request(
      application,
      "/api/v1/chain/tip?upstream=https%3A%2F%2Fevil.test",
    );

    expect(res.status).toBe(400);
    expect(await codeOf(res)).toBe("VALIDATION_ERROR");
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("surfaces a tip refusal as an upstream error", async () => {
    const fetchMock = stubFetch(() => new Response("nope", { status: 400 }));
    const { application } = setup();

    const res = await request(application, "/api/v1/chain/tip");

    expect(res.status).toBe(502);
    expect(await codeOf(res)).toBe("CHAIN_UPSTREAM_ERROR");
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});

describe("chain upstream allowlist", () => {
  it("refuses a configured upstream outside the allowlist before any outbound request", async () => {
    const fetchMock = stubFetch(() => jsonResponse([]));
    const { application } = setup({
      CHAIN_UPSTREAM_BASE_URL: "https://blockstream.info",
    });

    const res = await request(
      application,
      `/api/v1/chain/utxos?address=${ADDRESS}`,
    );

    expect(res.status).toBe(502);
    expect(await codeOf(res)).toBe("CHAIN_UPSTREAM_NOT_ALLOWED");
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("refuses an invalid address with the allowlist code when the upstream is not allowed", async () => {
    const fetchMock = stubFetch(() => jsonResponse([]));
    const { application } = setup({
      CHAIN_UPSTREAM_BASE_URL: "https://blockstream.info",
    });

    const res = await request(
      application,
      "/api/v1/chain/utxos?address=not-an-address",
    );

    expect(res.status).toBe(502);
    expect(await codeOf(res)).toBe("CHAIN_UPSTREAM_NOT_ALLOWED");
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("serves a configured upstream that the allowlist names", async () => {
    const fetchMock = stubFetch(() => jsonResponse([]));
    const { application } = setup({
      CHAIN_UPSTREAM_BASE_URL: "https://blockstream.info",
      CHAIN_UPSTREAM_ALLOWED_HOSTS: " Blockstream.Info , MEMPOOL.SPACE ",
    });

    const res = await request(
      application,
      `/api/v1/chain/utxos?address=${ADDRESS}`,
    );

    expect(res.status).toBe(200);
    expect(fetchMock).toHaveBeenCalledWith(
      `https://blockstream.info/api/address/${ADDRESS}/utxo`,
      expect.anything(),
    );
  });
});

describe("chain rate limit", () => {
  it("refuses a client beyond its budget and leaves another client served", async () => {
    stubFetch(() => jsonResponse([]));
    const { application, captured } = setup({ CHAIN_RATE_LIMIT_BUDGET: 2 });
    const path = `/api/v1/chain/utxos?address=${ADDRESS}`;

    expect((await request(application, path)).status).toBe(200);
    expect((await request(application, path)).status).toBe(200);
    const refused = await request(application, path);
    expect(refused.status).toBe(429);
    const refusal = await expectError(refused);
    expect(refusal.code).toBe("CHAIN_RATE_LIMITED");
    const details = refusal.details as { retryAfterMs?: unknown };
    expect(typeof details.retryAfterMs).toBe("number");
    const retryAfterMs = details.retryAfterMs as number;
    expect(Number.isInteger(retryAfterMs)).toBe(true);
    expect(retryAfterMs).toBeGreaterThanOrEqual(0);
    expect(retryAfterMs).toBeLessThanOrEqual(env.CHAIN_RATE_LIMIT_WINDOW_MS);
    expect(
      (await request(application, path, { remoteAddress: OTHER_PEER })).status,
    ).toBe(200);

    const ids = completedClientIds(captured);
    expect(ids.slice(0, 3)).toEqual([ids[0], ids[0], ids[0]]);
    expect(ids[3]).not.toBe(ids[0]);
  });

  it("names the window boundary that is left to wait", async () => {
    stubFetch(() => jsonResponse([]));
    const { application } = setup({ CHAIN_RATE_LIMIT_BUDGET: 1 });
    const path = `/api/v1/chain/utxos?address=${ADDRESS}`;
    const startedAt = Date.UTC(2026, 0, 1);
    const clock = vi.spyOn(Date, "now").mockReturnValue(startedAt);

    try {
      expect((await request(application, path)).status).toBe(200);
      const first = await expectError(await request(application, path));
      clock.mockReturnValue(startedAt + 1_000);
      const second = await expectError(await request(application, path));
      const firstWait = (first.details as { retryAfterMs: number })
        .retryAfterMs;
      const secondWait = (second.details as { retryAfterMs: number })
        .retryAfterMs;

      expect(firstWait).toBe(env.CHAIN_RATE_LIMIT_WINDOW_MS);
      expect(firstWait - secondWait).toBe(1_000);
    } finally {
      clock.mockRestore();
    }
  });

  it("shares one budget for forwarded headers a direct client could vary", async () => {
    stubFetch(() => jsonResponse([]));
    const { application } = setup({ CHAIN_RATE_LIMIT_BUDGET: 1 });
    const path = `/api/v1/chain/utxos?address=${ADDRESS}`;

    expect(
      (
        await request(application, path, {
          headers: { "x-forwarded-for": "198.51.100.1" },
        })
      ).status,
    ).toBe(200);
    const refused = await request(application, path, {
      headers: { "x-forwarded-for": "198.51.100.2" },
    });

    expect(refused.status).toBe(429);
    expect(await codeOf(refused)).toBe("CHAIN_RATE_LIMITED");
  });

  it("shares one budget across entries a client could prepend behind trusted proxies", async () => {
    stubFetch(() => jsonResponse([]));
    const { application } = setup({
      CHAIN_RATE_LIMIT_BUDGET: 1,
      TRUSTED_PROXY_HOPS: 2,
    });
    const path = `/api/v1/chain/utxos?address=${ADDRESS}`;

    expect(
      (
        await request(application, path, {
          headers: { "x-forwarded-for": "203.0.113.7, 10.0.0.9, 10.0.0.10" },
        })
      ).status,
    ).toBe(200);
    const refused = await request(application, path, {
      headers: { "x-forwarded-for": "9.9.9.9, 10.0.0.9, 10.0.0.10" },
    });

    expect(refused.status).toBe(429);
  });
});

describe("chain origin check", () => {
  it("refuses a foreign origin before any outbound request", async () => {
    const fetchMock = stubFetch(() => jsonResponse([]));
    const { application } = setup();

    const res = await request(
      application,
      `/api/v1/chain/utxos?address=${ADDRESS}`,
      { headers: { origin: "https://foreign.test" } },
    );

    expect(res.status).toBe(403);
    expect(await codeOf(res)).toBe("CHAIN_ORIGIN_FORBIDDEN");
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("serves the configured origin and a request with no origin", async () => {
    stubFetch(() => jsonResponse([]));
    const { application } = setup();
    const path = `/api/v1/chain/utxos?address=${ADDRESS}`;

    expect(
      (await request(application, path, { headers: { origin: WEB_ORIGIN } }))
        .status,
    ).toBe(200);
    expect((await request(application, path)).status).toBe(200);
  });
});

describe("chain redirect refusal", () => {
  const REDIRECT_TARGET = "https://evil.test/redirected";

  it("reports a redirected upstream as a refusal", async () => {
    const cases = [
      {
        path: `/api/v1/chain/utxos?address=${ADDRESS}`,
        code: "CHAIN_UTXO_LIMIT_EXCEEDED",
      },
      {
        path: `/api/v1/chain/history?address=${ADDRESS}`,
        code: "CHAIN_HISTORY_LIMIT_EXCEEDED",
      },
      { path: "/api/v1/chain/tip", code: "CHAIN_UPSTREAM_ERROR" },
      {
        path: `/api/v1/chain/outspend?txid=${TXID}&vout=0`,
        code: "CHAIN_UPSTREAM_ERROR",
      },
      {
        path: `/api/v1/chain/transaction?txid=${TXID}`,
        code: "CHAIN_UPSTREAM_ERROR",
      },
    ];

    for (const { path, code } of cases) {
      const fetchMock = stubFetch(
        () =>
          new Response(null, {
            status: 302,
            headers: { location: REDIRECT_TARGET },
          }),
      );
      const { application } = setup();

      const res = await request(application, path);

      expect(res.status).toBe(502);
      const refusal = await expectError(res);
      expect(refusal.code).toBe(code);
      expect(fetchMock).toHaveBeenCalledTimes(1);
      expect(fetchMock).not.toHaveBeenCalledWith(
        REDIRECT_TARGET,
        expect.anything(),
      );
      const body = JSON.stringify(refusal);
      expect(body).not.toContain(REDIRECT_TARGET);
      expect(body).not.toContain("evil.test");
      expect(body).not.toContain("mempool.space");
    }
  });
});

describe("chain refusal codes", () => {
  it("gives each refusal its own code and a non-200 status", async () => {
    const scenarios: Array<{ status: number; code: string }> = [];

    const record = async (res: Response) => {
      scenarios.push({ status: res.status, code: await codeOf(res) });
    };

    stubFetch(() => jsonResponse([]));
    const foreign = setup();
    await record(
      await request(foreign.application, "/api/v1/chain/tip", {
        headers: { origin: "https://foreign.test" },
      }),
    );

    const notAllowed = setup({
      CHAIN_UPSTREAM_BASE_URL: "https://blockstream.info",
    });
    await record(
      await request(
        notAllowed.application,
        `/api/v1/chain/utxos?address=${ADDRESS}`,
      ),
    );

    const budgeted = setup({ CHAIN_RATE_LIMIT_BUDGET: 1 });
    await request(budgeted.application, "/api/v1/chain/tip");
    await record(await request(budgeted.application, "/api/v1/chain/tip"));

    stubFetch(() => new Response("cap", { status: 400 }));
    const utxoCap = setup();
    await record(
      await request(
        utxoCap.application,
        `/api/v1/chain/utxos?address=${ADDRESS}`,
      ),
    );

    stubFetch(() => new Response("cap", { status: 400 }));
    const historyCap = setup();
    await record(
      await request(
        historyCap.application,
        `/api/v1/chain/history?address=${ADDRESS}`,
      ),
    );

    stubFetch(() => jsonResponse({}, 503));
    const upstreamError = setup();
    await record(
      await request(
        upstreamError.application,
        `/api/v1/chain/utxos?address=${ADDRESS}`,
      ),
    );

    stubHangingFetch();
    const timeout = setup({ CHAIN_UPSTREAM_TIMEOUT_MS: 5 });
    await record(
      await request(
        timeout.application,
        `/api/v1/chain/utxos?address=${ADDRESS}`,
      ),
    );

    stubFetch(() => jsonResponse({}));
    const invalidPayload = setup();
    await record(
      await request(invalidPayload.application, "/api/v1/chain/tip"),
    );

    stubFetch(() => new Response("Transaction not found", { status: 404 }));
    const transactionNotFound = setup();
    await record(
      await request(
        transactionNotFound.application,
        `/api/v1/chain/transaction?txid=${TXID}`,
      ),
    );

    stubRejectedFetch();
    const unreachable = setup();
    await record(
      await request(
        unreachable.application,
        `/api/v1/chain/utxos?address=${ADDRESS}`,
      ),
    );

    const codes = scenarios.map((scenario) => scenario.code);

    expect(codes).toHaveLength(10);
    expect(new Set(codes).size).toBe(codes.length);
    expect(codes).not.toContain("VALIDATION_ERROR");
    for (const scenario of scenarios) {
      expect(scenario.status).not.toBe(200);
    }
  });
});

describe("chain logging and envelopes", () => {
  it("never writes the address to a log line on the success path", async () => {
    stubFetch(() => jsonResponse([]));
    const { application, captured } = setup();

    await request(application, `/api/v1/chain/utxos?address=${ADDRESS}`);

    expect(captured.text()).not.toContain(ADDRESS);
  });

  it("never writes the address to a log line on failure paths", async () => {
    const upstreamRefusal = setup();
    stubFetch(() => new Response("cap", { status: 400 }));
    await request(
      upstreamRefusal.application,
      `/api/v1/chain/utxos?address=${ADDRESS}`,
    );

    const upstreamError = setup();
    stubFetch(() => jsonResponse({}, 503));
    await request(
      upstreamError.application,
      `/api/v1/chain/utxos?address=${ADDRESS}`,
    );

    const invalidPayload = setup();
    stubFetch(() => jsonResponse([{ txid: "txid" }]));
    await request(
      invalidPayload.application,
      `/api/v1/chain/utxos?address=${ADDRESS}`,
    );

    for (const { captured } of [
      upstreamRefusal,
      upstreamError,
      invalidPayload,
    ]) {
      expect(captured.text()).not.toContain(ADDRESS);
      expect(captured.text()).not.toContain("mempool.space");
      expect(captured.text()).not.toContain("/api/address");
    }
  });

  it("keeps the upstream URL and the address out of every error envelope", async () => {
    const cases: Array<() => Promise<Response>> = [];

    stubFetch(() => new Response("cap", { status: 400 }));
    const cap = setup();
    cases.push(() =>
      request(cap.application, `/api/v1/chain/utxos?address=${ADDRESS}`),
    );

    stubFetch(() => jsonResponse({}, 503));
    const upstream = setup();
    cases.push(() =>
      request(upstream.application, `/api/v1/chain/utxos?address=${ADDRESS}`),
    );

    for (const drive of cases) {
      const res = await drive();
      const body = JSON.stringify(await res.json());

      expect(body).not.toContain(ADDRESS);
      expect(body).not.toContain("mempool.space");
      expect(body).not.toContain("/api/address");
    }
  });
});
