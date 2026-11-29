import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { jsonResponse } from "../../test/json-response";
import { stubRejectedFetch } from "../../test/transport-failure";
import { createEsploraChainPort } from "./chain.esplora-adapter";
import type { ChainQueryResult } from "./chain.port";
import type { ChainConfig } from "./index";

const ADDRESS = "1A1zP1eP5QGefi2DMPTfTL5SLmv7DivfNa";

const config: ChainConfig = {
  upstreamBaseUrl: "https://mempool.space",
  allowedHosts: ["mempool.space"],
  historyPageBound: 5,
  timeoutMs: 50,
  upstreamRetryAfterMs: 2_000,
  webOrigin: "http://localhost:3000",
};

const port = () => createEsploraChainPort(config);

const stubJson = (payload: unknown, status = 200) => {
  const fetchMock = vi.fn(async () => jsonResponse(payload, status));
  vi.stubGlobal("fetch", fetchMock);

  return fetchMock;
};

const stubRateLimited = (headers: Record<string, string> = {}) => {
  const fetchMock = vi.fn(
    async () => new Response("429 Too Many Requests", { status: 429, headers }),
  );
  vi.stubGlobal("fetch", fetchMock);

  return fetchMock;
};

const expectRateLimited = async (
  read: () => Promise<ChainQueryResult<unknown>>,
  retryAfterMs: number,
  headers: Record<string, string> = { "retry-after": "3" },
) => {
  const fetchMock = stubRateLimited(headers);

  expect(await read()).toEqual({
    ok: false,
    failure: { reason: "rate-limited", retryAfterMs },
  });
  expect(fetchMock).toHaveBeenCalledTimes(1);
};

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("Esplora chain adapter utxos", () => {
  it("mirrors the upstream outputs and nulls an unconfirmed status", async () => {
    const fetchMock = stubJson([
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
    ]);

    const result = await port().fetchUtxos(ADDRESS);

    expect(result).toEqual({
      ok: true,
      data: [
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
      ],
    });
    expect(fetchMock).toHaveBeenCalledWith(
      `https://mempool.space/api/address/${ADDRESS}/utxo`,
      expect.objectContaining({ signal: expect.anything() }),
    );
  });

  it("returns an empty list when the address has no unspent outputs", async () => {
    stubJson([]);

    expect(await port().fetchUtxos(ADDRESS)).toEqual({ ok: true, data: [] });
  });

  it("refuses a confirmed status that omits a block field", async () => {
    stubJson([
      {
        txid: "confirmed-txid",
        vout: 0,
        value: 1,
        status: { confirmed: true, block_height: 800_000, block_hash: "hash" },
      },
    ]);

    expect(await port().fetchUtxos(ADDRESS)).toEqual({
      ok: false,
      failure: { reason: "invalid-payload" },
    });
  });

  it("refuses an output whose value is not an integer", async () => {
    stubJson([
      {
        txid: "txid",
        vout: 0,
        value: "150000",
        status: { confirmed: false },
      },
    ]);

    expect(await port().fetchUtxos(ADDRESS)).toEqual({
      ok: false,
      failure: { reason: "invalid-payload" },
    });
  });

  it("reports a refusal without a body and without retrying", async () => {
    const fetchMock = vi.fn(
      async () =>
        new Response("Too many unspent transaction outputs (>500).", {
          status: 400,
        }),
    );
    vi.stubGlobal("fetch", fetchMock);

    expect(await port().fetchUtxos(ADDRESS)).toEqual({
      ok: false,
      failure: { reason: "refused", status: 400 },
    });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("C4 — answers an upstream 429 with its readable Retry-After, not the configured wait", async () => {
    await expectRateLimited(() => port().fetchUtxos(ADDRESS), 3_000);
  });
});

describe("Esplora chain adapter failures", () => {
  it("reports an upstream 5xx as an upstream error and does not retry", async () => {
    const fetchMock = stubJson({}, 503);

    expect(await port().fetchUtxos(ADDRESS)).toEqual({
      ok: false,
      failure: { reason: "upstream-error", status: 503 },
    });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("reports an upstream 429 as a rate-limit refusal carrying the configured wait", async () => {
    await expectRateLimited(() => port().fetchUtxos(ADDRESS), 2_000, {});
  });

  it("reports a timeout when the upstream does not answer", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(
        (_input: string, init?: RequestInit) =>
          new Promise<Response>((_resolve, reject) => {
            init?.signal?.addEventListener("abort", () => {
              reject(
                new DOMException("The operation was aborted.", "AbortError"),
              );
            });
          }),
      ),
    );

    const result = await createEsploraChainPort({
      ...config,
      timeoutMs: 5,
    }).fetchTipHeight();

    expect(result).toEqual({ ok: false, failure: { reason: "timeout" } });
  });

  it("reports a truncated body as an invalid payload", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response("{", { status: 200 })),
    );

    expect(await port().fetchTipHeight()).toEqual({
      ok: false,
      failure: { reason: "invalid-payload" },
    });
  });

  it("reports a rejected request as unreachable on every query", async () => {
    const TXID = "4a".repeat(32);
    const fetchMock = stubRejectedFetch();

    const results = [
      await port().fetchUtxos(ADDRESS),
      await port().fetchHistory(ADDRESS),
      await port().fetchTipHeight(),
      await port().fetchOutspend(TXID, 0),
      await port().fetchTransaction(TXID),
    ];

    expect(results).toEqual([
      { ok: false, failure: { reason: "unreachable" } },
      { ok: false, failure: { reason: "unreachable" } },
      { ok: false, failure: { reason: "unreachable" } },
      { ok: false, failure: { reason: "unreachable" } },
      { ok: false, failure: { reason: "unreachable" } },
    ]);
    expect(fetchMock).toHaveBeenCalledTimes(results.length);
  });
});

describe("Esplora chain adapter outspend", () => {
  const TXID = "4a".repeat(32);
  const SPENDING_TXID = "4b".repeat(32);

  it("C16 — mirrors a confirmed spend with its transaction and input index", async () => {
    const fetchMock = stubJson({
      spent: true,
      txid: SPENDING_TXID,
      vin: 1,
      status: {
        confirmed: true,
        block_height: 800_010,
        block_hash: "hash",
        block_time: 1_700_000_060,
      },
    });

    expect(await port().fetchOutspend(TXID, 0)).toEqual({
      ok: true,
      data: {
        spent: true,
        txid: SPENDING_TXID,
        vin: 1,
        status: {
          block_height: 800_010,
          block_hash: "hash",
          block_time: 1_700_000_060,
        },
      },
    });
    expect(fetchMock).toHaveBeenCalledWith(
      `https://mempool.space/api/tx/${TXID}/outspend/0`,
      expect.objectContaining({ signal: expect.anything() }),
    );
  });

  it("C16 — mirrors an unconfirmed spend's absent block fields as explicit nulls", async () => {
    stubJson({
      spent: true,
      txid: SPENDING_TXID,
      vin: 0,
      status: { confirmed: false },
    });

    expect(await port().fetchOutspend(TXID, 3)).toEqual({
      ok: true,
      data: {
        spent: true,
        txid: SPENDING_TXID,
        vin: 0,
        status: { block_height: null, block_hash: null, block_time: null },
      },
    });
  });

  it("C17 — mirrors an unspent answer as spent false", async () => {
    stubJson({ spent: false });

    expect(await port().fetchOutspend(TXID, 0)).toEqual({
      ok: true,
      data: { spent: false },
    });
  });

  it("C16 — refuses a body without a spent boolean", async () => {
    stubJson({ txid: SPENDING_TXID });

    expect(await port().fetchOutspend(TXID, 0)).toEqual({
      ok: false,
      failure: { reason: "invalid-payload" },
    });
  });

  it.each([
    [
      "a confirmed status that omits the height",
      { confirmed: true, block_hash: "hash", block_time: 1_700_000_060 },
    ],
    [
      "a confirmed status that omits the time",
      { confirmed: true, block_height: 800_010, block_hash: "hash" },
    ],
  ])("C16 — refuses %s", async (_label, status) => {
    stubJson({ spent: true, txid: SPENDING_TXID, vin: 0, status });

    expect(await port().fetchOutspend(TXID, 0)).toEqual({
      ok: false,
      failure: { reason: "invalid-payload" },
    });
  });

  it("C17 — reports a refusal as a refusal, never as an unspent output", async () => {
    const fetchMock = vi.fn(async () => new Response("nope", { status: 400 }));
    vi.stubGlobal("fetch", fetchMock);

    expect(await port().fetchOutspend(TXID, 0)).toEqual({
      ok: false,
      failure: { reason: "refused", status: 400 },
    });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("C4 — answers an upstream 429 with its readable Retry-After, not the configured wait", async () => {
    await expectRateLimited(() => port().fetchOutspend(TXID, 0), 3_000);
  });

  it("C5 — falls back to the configured wait when Retry-After is unreadable", async () => {
    await expectRateLimited(() => port().fetchOutspend(TXID, 0), 2_000, {
      "retry-after": "Wed, 21 Oct 2015 07:28:00 GMT",
    });
  });
});

describe("Esplora chain adapter transaction", () => {
  const TXID = "4a".repeat(32);

  it("C16 — mirrors the transaction's fee and status", async () => {
    const fetchMock = stubJson({
      txid: TXID,
      fee: 1_000,
      status: {
        confirmed: true,
        block_height: 800_010,
        block_hash: "hash",
        block_time: 1_700_000_060,
      },
    });

    expect(await port().fetchTransaction(TXID)).toEqual({
      ok: true,
      data: {
        txid: TXID,
        fee: 1_000,
        status: {
          block_height: 800_010,
          block_hash: "hash",
          block_time: 1_700_000_060,
        },
      },
    });
    expect(fetchMock).toHaveBeenCalledWith(
      `https://mempool.space/api/tx/${TXID}`,
      expect.objectContaining({ signal: expect.anything() }),
    );
  });

  it("C16 — mirrors a mempool transaction's absent block fields as explicit nulls", async () => {
    stubJson({
      txid: TXID,
      fee: 250,
      status: { confirmed: false },
    });

    expect(await port().fetchTransaction(TXID)).toEqual({
      ok: true,
      data: {
        txid: TXID,
        fee: 250,
        status: { block_height: null, block_hash: null, block_time: null },
      },
    });
  });

  it("C16 — refuses a transaction without a fee", async () => {
    stubJson({ txid: TXID, status: { confirmed: false } });

    expect(await port().fetchTransaction(TXID)).toEqual({
      ok: false,
      failure: { reason: "invalid-payload" },
    });
  });

  it("C17 — reports the upstream's 404 as a refusal with its status", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response("Transaction not found", { status: 404 })),
    );

    expect(await port().fetchTransaction(TXID)).toEqual({
      ok: false,
      failure: { reason: "refused", status: 404 },
    });
  });

  it("C17 — reports an upstream 429 as a rate-limit refusal carrying the configured wait", async () => {
    stubRateLimited();

    expect(await port().fetchTransaction(TXID)).toEqual({
      ok: false,
      failure: { reason: "rate-limited", retryAfterMs: 2_000 },
    });
  });

  it("C4 — answers an upstream 429 with its readable Retry-After, not the configured wait", async () => {
    await expectRateLimited(() => port().fetchTransaction(TXID), 3_000);
  });
});

describe("Esplora chain adapter history", () => {
  const HISTORY_TXID = "5a".repeat(32);
  const SPENT_TXID = "5b".repeat(32);
  const SECOND_TXID = "5c".repeat(32);
  const THIRD_TXID = "5d".repeat(32);

  const page = (overrides: Record<string, unknown> = {}) => [
    {
      txid: HISTORY_TXID,
      status: {
        confirmed: true,
        block_height: 800_000,
        block_hash: "hash",
        block_time: 1_700_000_000,
      },
      vin: [{ txid: SPENT_TXID, vout: 1 }],
      vout: [
        {
          scriptpubkey_address: ADDRESS,
          value: 150_000,
        },
        { scriptpubkey_address: null, value: 4_000 },
      ],
      ...overrides,
    },
  ];

  const transaction = (txid: string, confirmed: boolean) => ({
    txid,
    status: confirmed
      ? {
          confirmed: true,
          block_height: 800_000,
          block_hash: "hash",
          block_time: 1_700_000_000,
        }
      : { confirmed: false },
    vin: [{ txid: SPENT_TXID, vout: 1 }],
    vout: [{ scriptpubkey_address: ADDRESS, value: 1_000 }],
  });

  const mappedTransaction = (txid: string) => ({
    txid,
    status: {
      block_height: 800_000,
      block_hash: "hash",
      block_time: 1_700_000_000,
    },
    vin: [{ txid: SPENT_TXID, vout: 1 }],
    vout: [{ n: 0, value: 1_000, scriptpubkey_address: ADDRESS }],
  });

  const mappedPage = () => [
    {
      txid: HISTORY_TXID,
      status: {
        block_height: 800_000,
        block_hash: "hash",
        block_time: 1_700_000_000,
      },
      vin: [{ txid: SPENT_TXID, vout: 1 }],
      vout: [
        { n: 0, value: 150_000, scriptpubkey_address: ADDRESS },
        { n: 1, value: 4_000, scriptpubkey_address: null },
      ],
    },
  ];

  const envelope = (
    data: unknown[],
    nextCursor: string | null = null,
    prevCursor: string | null = null,
  ) => ({
    ok: true,
    data: {
      data,
      pagination: {
        nextCursor,
        prevCursor,
        hasNextPage: nextCursor !== null,
      },
    },
  });

  const pageUrl = (cursor?: string): string =>
    cursor === undefined
      ? `https://mempool.space/api/address/${ADDRESS}/txs`
      : `https://mempool.space/api/address/${ADDRESS}/txs/chain/${cursor}`;

  const stubPages = (pages: Record<string, unknown> = {}) => {
    const fetchMock = vi.fn(async (input: string) =>
      jsonResponse(pages[String(input)] ?? []),
    );
    vi.stubGlobal("fetch", fetchMock);

    return fetchMock;
  };

  const expectInvalidPayload = async (read: () => Promise<unknown>) => {
    expect(await read()).toEqual({
      ok: false,
      failure: { reason: "invalid-payload" },
    });
  };

  it("C3, C5 — mirrors the first page inside the cursor envelope", async () => {
    const fetchMock = stubPages({ [pageUrl()]: page() });

    expect(await port().fetchHistory(ADDRESS)).toEqual(envelope(mappedPage()));
    expect(fetchMock).toHaveBeenCalledWith(
      pageUrl(),
      expect.objectContaining({ signal: expect.anything() }),
    );
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("C4 — nulls an unconfirmed transaction's block fields", async () => {
    stubPages({ [pageUrl()]: page({ status: { confirmed: false } }) });

    expect(await port().fetchHistory(ADDRESS)).toEqual(
      envelope([
        expect.objectContaining({
          status: { block_height: null, block_hash: null, block_time: null },
        }),
      ]),
    );
  });

  it("C4 — refuses a confirmed transaction that omits a block field", async () => {
    stubPages({
      [pageUrl()]: page({
        status: { confirmed: true, block_height: 800_000, block_hash: "hash" },
      }),
    });

    expect(await port().fetchHistory(ADDRESS)).toEqual({
      ok: false,
      failure: { reason: "invalid-payload" },
    });
  });

  it("C3, C7 — asks the chain route from the cursor the caller supplied", async () => {
    const fetchMock = stubPages();

    expect(await port().fetchHistory(ADDRESS, HISTORY_TXID)).toEqual(
      envelope([], null, HISTORY_TXID),
    );
    expect(fetchMock).toHaveBeenCalledWith(
      pageUrl(HISTORY_TXID),
      expect.objectContaining({ signal: expect.anything() }),
    );
    expect(JSON.stringify(fetchMock.mock.calls)).not.toContain("after_txid");
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("C4 — continues from the last confirmed txid when the page ends unconfirmed", async () => {
    const fetchMock = stubPages({
      [pageUrl()]: [
        transaction(SECOND_TXID, true),
        transaction(THIRD_TXID, false),
      ],
    });

    expect(await port().fetchHistory(ADDRESS)).toEqual(
      envelope([
        mappedTransaction(SECOND_TXID),
        {
          ...mappedTransaction(THIRD_TXID),
          status: { block_height: null, block_hash: null, block_time: null },
        },
      ]),
    );
    expect(fetchMock.mock.calls.map(([input]) => String(input))).toEqual([
      pageUrl(),
      pageUrl(SECOND_TXID),
    ]);
  });

  it("C4 — ends the walk on a page carrying no confirmed transaction", async () => {
    const fetchMock = stubPages({
      [pageUrl()]: [transaction(THIRD_TXID, false)],
    });

    expect(await port().fetchHistory(ADDRESS)).toEqual(
      envelope([
        {
          ...mappedTransaction(THIRD_TXID),
          status: { block_height: null, block_hash: null, block_time: null },
        },
      ]),
    );
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("C4 — refuses a page whose last txid is the cursor that produced it", async () => {
    stubPages({ [pageUrl(HISTORY_TXID)]: page() });

    expect(await port().fetchHistory(ADDRESS, HISTORY_TXID)).toEqual({
      ok: false,
      failure: { reason: "invalid-payload" },
    });
  });

  it("C6 — answers 'more' at the bound without reading past it", async () => {
    const fetchMock = stubPages({
      [pageUrl()]: [transaction(HISTORY_TXID, true)],
      [pageUrl(HISTORY_TXID)]: [transaction(SECOND_TXID, true)],
      [pageUrl(SECOND_TXID)]: [transaction(THIRD_TXID, true)],
    });
    const bounded = createEsploraChainPort({
      ...config,
      historyPageBound: 2,
    });

    expect(await bounded.fetchHistory(ADDRESS)).toEqual(
      envelope(
        [mappedTransaction(HISTORY_TXID), mappedTransaction(SECOND_TXID)],
        SECOND_TXID,
      ),
    );
    expect(fetchMock.mock.calls.map(([input]) => String(input))).toEqual([
      pageUrl(),
      pageUrl(HISTORY_TXID),
    ]);
  });

  it("C6 — answers a history shorter than the bound in one answer", async () => {
    stubPages({ [pageUrl()]: [transaction(HISTORY_TXID, true)] });

    expect(await port().fetchHistory(ADDRESS)).toEqual(
      envelope([mappedTransaction(HISTORY_TXID)]),
    );
  });

  it("C6 — reports a history refusal as a refusal and does not retry it", async () => {
    const fetchMock = vi.fn(
      async () => new Response("last seen txid not found", { status: 400 }),
    );
    vi.stubGlobal("fetch", fetchMock);

    expect(await port().fetchHistory(ADDRESS, HISTORY_TXID)).toEqual({
      ok: false,
      failure: { reason: "refused", status: 400 },
    });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it.each([
    ["an object instead of a page", { txid: HISTORY_TXID }],
    ["a page of bare txids", [{ txid: HISTORY_TXID }]],
    [
      "a page whose transaction has no vout",
      [{ ...page()[0], vout: undefined }],
    ],
  ])("C5 — refuses %s as an invalid payload", async (_label, payload) => {
    stubPages({ [pageUrl()]: payload });

    await expectInvalidPayload(() => port().fetchHistory(ADDRESS));
  });

  it("C28 — reads a coinbase input's zero outpoint as an absent outpoint", async () => {
    stubPages({
      [pageUrl()]: page({
        vin: [
          {
            txid: "0".repeat(64),
            vout: 4_294_967_295,
            is_coinbase: true,
            prevout: null,
          },
        ],
      }),
    });

    expect(await port().fetchHistory(ADDRESS)).toEqual(
      envelope([
        expect.objectContaining({ vin: [{ txid: null, vout: null }] }),
      ]),
    );
  });

  it("C28 — reads a coinbase input that omits the outpoint as an absent outpoint", async () => {
    stubPages({ [pageUrl()]: page({ vin: [{ is_coinbase: true }] }) });

    expect(await port().fetchHistory(ADDRESS)).toEqual(
      envelope([
        expect.objectContaining({ vin: [{ txid: null, vout: null }] }),
      ]),
    );
  });

  it("C28 — refuses an input that names no outpoint and is not coinbase", async () => {
    stubPages({
      [pageUrl()]: page({ vin: [{ is_coinbase: false, prevout: null }] }),
    });

    expect(await port().fetchHistory(ADDRESS)).toEqual({
      ok: false,
      failure: { reason: "invalid-payload" },
    });
  });

  describe("pacing a page read", () => {
    const stubPacedPage = () => {
      const fetchMock = vi.fn(async (input: string) =>
        jsonResponse(
          String(input).includes("/txs/chain/")
            ? []
            : [transaction(HISTORY_TXID, true)],
        ),
      );
      vi.stubGlobal("fetch", fetchMock);

      return fetchMock;
    };

    beforeEach(() => {
      vi.useFakeTimers();
      vi.spyOn(Math, "random").mockReturnValue(0);
    });

    afterEach(() => {
      vi.useRealTimers();
      vi.restoreAllMocks();
    });

    it("C9 — waits the upstream's Retry-After, jittered, when it is readable", async () => {
      vi.spyOn(Math, "random").mockReturnValue(0.5);
      const fetchMock = stubPacedPage();
      fetchMock.mockResolvedValueOnce(
        new Response("429 Too Many Requests", {
          status: 429,
          headers: { "retry-after": "3" },
        }),
      );

      const result = port().fetchHistory(ADDRESS);

      await vi.advanceTimersByTimeAsync(3_124);
      expect(fetchMock).toHaveBeenCalledTimes(1);

      await vi.advanceTimersByTimeAsync(1);

      expect(await result).toEqual(envelope([mappedTransaction(HISTORY_TXID)]));
      expect(fetchMock.mock.calls[0]?.[0]).toBe(pageUrl());
    });

    it("C9 — backs off with jitter when the upstream names no wait", async () => {
      vi.spyOn(Math, "random").mockReturnValue(0.5);
      const fetchMock = stubPacedPage();
      fetchMock.mockResolvedValueOnce(
        new Response("429 Too Many Requests", { status: 429 }),
      );

      const result = port().fetchHistory(ADDRESS);

      await vi.advanceTimersByTimeAsync(2_000 + 125);
      expect(fetchMock.mock.calls[1]?.[0]).toBe(pageUrl());
      expect(await result).toEqual(envelope([mappedTransaction(HISTORY_TXID)]));
    });

    it("C9 — falls back to the backoff when Retry-After is unreadable", async () => {
      const fetchMock = stubPacedPage();
      fetchMock.mockResolvedValueOnce(
        new Response("429 Too Many Requests", {
          status: 429,
          headers: { "retry-after": "Wed, 21 Oct 2015 07:28:00 GMT" },
        }),
      );

      const result = port().fetchHistory(ADDRESS);

      await vi.advanceTimersByTimeAsync(2_000);

      expect(await result).toEqual(envelope([mappedTransaction(HISTORY_TXID)]));
      expect(fetchMock.mock.calls[1]?.[0]).toBe(pageUrl());
    });

    it("C10 — stops at the attempt cap and names no wait", async () => {
      const fetchMock = stubRateLimited();

      const result = port().fetchHistory(ADDRESS);

      await vi.advanceTimersByTimeAsync(6_000);

      expect(await result).toEqual({
        ok: false,
        failure: { reason: "rate-limited" },
      });
      expect(fetchMock).toHaveBeenCalledTimes(3);
      expect(JSON.stringify(await result)).not.toContain(ADDRESS);
      expect(JSON.stringify(await result)).not.toContain("mempool.space");
    });

    it("C10 — hands back a wait above the ceiling instead of spending it", async () => {
      const fetchMock = stubRateLimited({ "retry-after": "31" });

      expect(await port().fetchHistory(ADDRESS)).toEqual({
        ok: false,
        failure: { reason: "rate-limited", retryAfterMs: 31_000 },
      });
      expect(fetchMock).toHaveBeenCalledTimes(1);
    });
  });
});

describe("Esplora chain adapter tip", () => {
  it("reads the tip height from the upstream's text payload", async () => {
    const fetchMock = vi.fn(
      async () => new Response("972230", { status: 200 }),
    );
    vi.stubGlobal("fetch", fetchMock);

    expect(await port().fetchTipHeight()).toEqual({ ok: true, data: 972_230 });
    expect(fetchMock).toHaveBeenCalledWith(
      "https://mempool.space/api/blocks/tip/height",
      expect.objectContaining({ signal: expect.anything() }),
    );
  });

  it("C4 — answers an upstream 429 with its readable Retry-After, not the configured wait", async () => {
    await expectRateLimited(() => port().fetchTipHeight(), 3_000);
  });

  it("C5 — falls back to the configured wait when Retry-After is unreadable", async () => {
    await expectRateLimited(() => port().fetchTipHeight(), 2_000, {
      "retry-after": "Wed, 21 Oct 2015 07:28:00 GMT",
    });
  });
});
