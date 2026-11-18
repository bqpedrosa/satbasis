import { afterEach, describe, expect, it, vi } from "vitest";
import { jsonResponse } from "../../test/json-response";
import { stubRejectedFetch } from "../../test/transport-failure";
import { createEsploraChainPort } from "./chain.esplora-adapter";
import type { ChainConfig } from "./index";

const ADDRESS = "1A1zP1eP5QGefi2DMPTfTL5SLmv7DivfNa";

const config: ChainConfig = {
  upstreamBaseUrl: "https://mempool.space",
  allowedHosts: ["mempool.space"],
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
    const fetchMock = vi.fn(
      async () => new Response("429 Too Many Requests", { status: 429 }),
    );
    vi.stubGlobal("fetch", fetchMock);

    expect(await port().fetchUtxos(ADDRESS)).toEqual({
      ok: false,
      failure: { reason: "rate-limited", retryAfterMs: 2_000 },
    });
    expect(fetchMock).toHaveBeenCalledTimes(1);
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
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response("429 Too Many Requests", { status: 429 })),
    );

    expect(await port().fetchTransaction(TXID)).toEqual({
      ok: false,
      failure: { reason: "rate-limited", retryAfterMs: 2_000 },
    });
  });
});

describe("Esplora chain adapter history", () => {
  const HISTORY_TXID = "5a".repeat(32);
  const SPENT_TXID = "5b".repeat(32);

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

  it("C1 — mirrors a history page, numbering outputs by their position", async () => {
    const fetchMock = stubJson(page());

    expect(await port().fetchHistory(ADDRESS)).toEqual({
      ok: true,
      data: [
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
      ],
    });
    expect(fetchMock).toHaveBeenCalledWith(
      `https://mempool.space/api/address/${ADDRESS}/txs`,
      expect.objectContaining({ signal: expect.anything() }),
    );
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("C1 — nulls an unconfirmed transaction's block fields", async () => {
    stubJson(page({ status: { confirmed: false } }));

    const result = await port().fetchHistory(ADDRESS);

    expect(result).toEqual({
      ok: true,
      data: [
        expect.objectContaining({
          status: { block_height: null, block_hash: null, block_time: null },
        }),
      ],
    });
  });

  it("C2 — refuses a confirmed transaction that omits a block field", async () => {
    stubJson(
      page({
        status: { confirmed: true, block_height: 800_000, block_hash: "hash" },
      }),
    );

    expect(await port().fetchHistory(ADDRESS)).toEqual({
      ok: false,
      failure: { reason: "invalid-payload" },
    });
  });

  it("C4 — pages with the documented chain route, never a query parameter", async () => {
    const fetchMock = stubJson([]);

    await port().fetchHistory(ADDRESS, HISTORY_TXID);

    expect(fetchMock).toHaveBeenCalledWith(
      `https://mempool.space/api/address/${ADDRESS}/txs/chain/${HISTORY_TXID}`,
      expect.objectContaining({ signal: expect.anything() }),
    );
    expect(JSON.stringify(fetchMock.mock.calls)).not.toContain("after_txid");
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("C5 — reads a genuine empty page as the end of the history", async () => {
    stubJson([]);

    expect(await port().fetchHistory(ADDRESS, HISTORY_TXID)).toEqual({
      ok: true,
      data: [],
    });
  });

  it.each([
    ["an object instead of a page", { txid: HISTORY_TXID }],
    ["a page of bare txids", [{ txid: HISTORY_TXID }]],
    [
      "a page whose transaction has no vout",
      [{ ...page()[0], vout: undefined }],
    ],
  ])("C5 — refuses %s as an invalid payload", async (_label, payload) => {
    stubJson(payload);

    expect(await port().fetchHistory(ADDRESS)).toEqual({
      ok: false,
      failure: { reason: "invalid-payload" },
    });
  });

  it("C6 — reports a history refusal as a refusal without retrying", async () => {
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

  it("C6 — reports a throttled history page as a rate-limit refusal", async () => {
    stubJson({}, 429);

    expect(await port().fetchHistory(ADDRESS)).toEqual({
      ok: false,
      failure: { reason: "rate-limited", retryAfterMs: 2_000 },
    });
  });

  it("C28 — reads a coinbase input's zero outpoint as an absent outpoint", async () => {
    stubJson(
      page({
        vin: [
          {
            txid: "0".repeat(64),
            vout: 4_294_967_295,
            is_coinbase: true,
            prevout: null,
          },
        ],
      }),
    );

    expect(await port().fetchHistory(ADDRESS)).toEqual({
      ok: true,
      data: [expect.objectContaining({ vin: [{ txid: null, vout: null }] })],
    });
  });

  it("C28 — reads a coinbase input that omits the outpoint as an absent outpoint", async () => {
    stubJson(page({ vin: [{ is_coinbase: true }] }));

    expect(await port().fetchHistory(ADDRESS)).toEqual({
      ok: true,
      data: [expect.objectContaining({ vin: [{ txid: null, vout: null }] })],
    });
  });

  it("C28 — refuses an input that names no outpoint and is not coinbase", async () => {
    stubJson(page({ vin: [{ is_coinbase: false, prevout: null }] }));

    expect(await port().fetchHistory(ADDRESS)).toEqual({
      ok: false,
      failure: { reason: "invalid-payload" },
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
});
