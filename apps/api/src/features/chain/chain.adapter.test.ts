import { afterEach, describe, expect, it, vi } from "vitest";
import { jsonResponse } from "../../test/json-response";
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
});

describe("Esplora chain adapter history and tip", () => {
  it("counts the transactions the history page carries", async () => {
    stubJson([{ txid: "a" }, { txid: "b" }, { txid: "c" }]);

    expect(await port().fetchTransactionCount(ADDRESS)).toEqual({
      ok: true,
      data: 3,
    });
  });

  it("reports a history refusal as a refusal rather than a zero count", async () => {
    stubJson({}, 400);

    expect(await port().fetchTransactionCount(ADDRESS)).toEqual({
      ok: false,
      failure: { reason: "refused", status: 400 },
    });
  });

  it("reports a throttled history page as a rate-limit refusal, not a refusal", async () => {
    stubJson({}, 429);

    expect(await port().fetchTransactionCount(ADDRESS)).toEqual({
      ok: false,
      failure: { reason: "rate-limited", retryAfterMs: 2_000 },
    });
  });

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
