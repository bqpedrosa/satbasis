import { HttpResponse, http } from "msw/http";
import { describe, expect, it } from "vitest";
import { ChainQueryFailure, type ChainQueryPort } from "@/lib/chain";
import { server } from "@/mocks";
import { createChainQueryPort } from "./chain-query.adapter";

const ADDRESS = "bc1qcr8te4kr609gcawutmrza0j4xv80jy8z306fyu";

const TXID = "c".repeat(64);

const answerHistory = (body: Record<string, unknown>, status = 200): void => {
  server.use(
    http.get("*/api/v1/chain/history", () =>
      HttpResponse.json(body, { status }),
    ),
  );
};

const historyEnvelope = (
  data: unknown[],
  pagination: {
    nextCursor: string | null;
    prevCursor: string | null;
    hasNextPage: boolean;
  } = { nextCursor: null, prevCursor: null, hasNextPage: false },
): Record<string, unknown> => ({ success: true, data: { data, pagination } });

const answerUtxos = (body: Record<string, unknown>, status = 200): void => {
  server.use(
    http.get("*/api/v1/chain/utxos", () => HttpResponse.json(body, { status })),
  );
};

const answerEveryChainRead = (
  body: Record<string, unknown>,
  status = 200,
): void => {
  server.use(
    http.get("*/api/v1/chain/*", () => HttpResponse.json(body, { status })),
  );
};

const confirmation = (status: {
  block_height: number | null;
  block_hash: string | null;
  block_time: number | null;
}) => ({
  txid: TXID,
  vout: 2,
  value: 54_321,
  status,
});

const failureOf = async (
  run: () => Promise<unknown>,
): Promise<ChainQueryFailure> => {
  try {
    await run();
  } catch (error) {
    if (error instanceof ChainQueryFailure) {
      return error;
    }

    throw error;
  }

  throw new Error("the port did not fail");
};

describe("the chain-query adapter", () => {
  it("C5 — answers a page of one address's history inside the envelope", async () => {
    answerHistory(
      historyEnvelope([
        {
          txid: TXID,
          status: {
            block_height: 800_000,
            block_hash: "hash",
            block_time: 1_700_000_000,
          },
          vin: [{ txid: "e".repeat(64), vout: 1 }],
          vout: [{ n: 0, value: 54_321, scriptpubkey_address: ADDRESS }],
        },
      ]),
    );

    await expect(createChainQueryPort().history(ADDRESS)).resolves.toEqual({
      transactions: [
        {
          txid: TXID,
          blockHeight: 800_000,
          blockTime: 1_700_000_000_000,
          vin: [{ txid: "e".repeat(64), vout: 1 }],
          vout: [{ n: 0, valueSats: 54_321, address: ADDRESS }],
        },
      ],
      nextCursor: null,
      hasNextPage: false,
    });
  });

  it("C5, C7 — sends the cursor and answers the relay's continuation", async () => {
    const queries: URLSearchParams[] = [];
    server.use(
      http.get("*/api/v1/chain/history", ({ request }) => {
        queries.push(new URL(request.url).searchParams);

        return HttpResponse.json(
          historyEnvelope([], {
            nextCursor: null,
            prevCursor: TXID,
            hasNextPage: false,
          }),
        );
      }),
    );

    await expect(
      createChainQueryPort().history(ADDRESS, TXID),
    ).resolves.toEqual({
      transactions: [],
      nextCursor: null,
      hasNextPage: false,
    });
    expect(queries[0]?.get("cursor")).toBe(TXID);
    expect(queries[0]?.has("afterTxid")).toBe(false);
  });

  it("C5 — refuses an answer that carries no pagination", async () => {
    answerHistory({ success: true, data: [] });

    const failure = await failureOf(() =>
      createChainQueryPort().history(ADDRESS),
    );

    expect(failure.code).toBe("CHAIN_UPSTREAM_INVALID_PAYLOAD");
  });

  it("C1, C28 — carries a coinbase input through as an absent outpoint", async () => {
    answerHistory(
      historyEnvelope([
        {
          txid: TXID,
          status: {
            block_height: null,
            block_hash: null,
            block_time: null,
          },
          vin: [{ txid: null, vout: null }],
          vout: [{ n: 0, value: 1_000, scriptpubkey_address: ADDRESS }],
        },
      ]),
    );

    await expect(createChainQueryPort().history(ADDRESS)).resolves.toEqual({
      transactions: [
        {
          txid: TXID,
          blockHeight: null,
          blockTime: null,
          vin: [{ txid: null, vout: null }],
          vout: [{ n: 0, valueSats: 1_000, address: ADDRESS }],
        },
      ],
      nextCursor: null,
      hasNextPage: false,
    });
  });

  it("C2 — refuses a half-confirmed history transaction rather than inventing a field", async () => {
    answerHistory(
      historyEnvelope([
        {
          txid: TXID,
          status: { block_height: 800_000, block_hash: null, block_time: null },
          vin: [],
          vout: [],
        },
      ]),
    );

    const failure = await failureOf(() =>
      createChainQueryPort().history(ADDRESS),
    );

    expect(failure.code).toBe("CHAIN_UPSTREAM_INVALID_PAYLOAD");
  });

  it("converts the relay's output into the observed shape", async () => {
    answerUtxos({
      success: true,
      data: [
        confirmation({
          block_height: 800_000,
          block_hash: "hash",
          block_time: 1_700_000_000,
        }),
      ],
    });

    await expect(createChainQueryPort().utxos(ADDRESS)).resolves.toEqual([
      {
        txid: TXID,
        vout: 2,
        valueSats: 54_321,
        blockHeight: 800_000,
        blockTime: 1_700_000_000_000,
      },
    ]);
  });

  it("keeps an unconfirmed output unconfirmed", async () => {
    answerUtxos({
      success: true,
      data: [
        confirmation({
          block_height: null,
          block_hash: null,
          block_time: null,
        }),
      ],
    });

    await expect(createChainQueryPort().utxos(ADDRESS)).resolves.toEqual([
      {
        txid: TXID,
        vout: 2,
        valueSats: 54_321,
        blockHeight: null,
        blockTime: null,
      },
    ]);
  });

  it("refuses a half-confirmed output rather than inventing a field", async () => {
    answerUtxos({
      success: true,
      data: [
        confirmation({
          block_height: 800_000,
          block_hash: "hash",
          block_time: null,
        }),
      ],
    });

    const failure = await failureOf(() =>
      createChainQueryPort().utxos(ADDRESS),
    );

    expect(failure.code).toBe("CHAIN_UPSTREAM_INVALID_PAYLOAD");
  });

  it("answers an empty list rather than a refusal", async () => {
    answerUtxos({ success: true, data: [] });

    await expect(createChainQueryPort().utxos(ADDRESS)).resolves.toEqual([]);
  });

  it("carries a relay refusal code through", async () => {
    answerHistory(
      {
        success: false,
        error: { code: "CHAIN_RATE_LIMITED", message: "Too many requests" },
      },
      429,
    );

    const failure = await failureOf(() =>
      createChainQueryPort().history(ADDRESS),
    );

    expect(failure.code).toBe("CHAIN_RATE_LIMITED");
    expect(failure.retryAfterMs).toBeUndefined();
  });

  it("keeps the upstream-unreachable code on every query the port exposes", async () => {
    answerEveryChainRead(
      {
        success: false,
        error: {
          code: "CHAIN_UPSTREAM_UNREACHABLE",
          message: "The chain service could not be reached",
        },
      },
      502,
    );

    const port = createChainQueryPort();
    const reads: Record<keyof ChainQueryPort, () => Promise<unknown>> = {
      history: () => port.history(ADDRESS),
      utxos: () => port.utxos(ADDRESS),
      outspend: () => port.outspend(TXID, 0),
      transaction: () => port.transaction(TXID),
    };

    for (const member of Object.keys(port) as Array<keyof ChainQueryPort>) {
      const failure = await failureOf(reads[member]);

      expect(failure.code).toBe("CHAIN_UPSTREAM_UNREACHABLE");
      expect(failure.retryAfterMs).toBeUndefined();
    }
  });

  it("carries the wait the relay names in its details", async () => {
    answerHistory(
      {
        success: false,
        error: {
          code: "CHAIN_RATE_LIMITED",
          message: "Too many requests",
          details: { retryAfterMs: 4500 },
        },
      },
      429,
    );

    const failure = await failureOf(() =>
      createChainQueryPort().history(ADDRESS),
    );

    expect(failure.retryAfterMs).toBe(4500);
  });

  it.each([
    { details: {}, label: "no wait" },
    { details: { retryAfterMs: -1 }, label: "a negative wait" },
    { details: { retryAfterMs: "soon" }, label: "a wait that is not a number" },
    {
      details: { retryAfterMs: Number.POSITIVE_INFINITY },
      label: "an infinite wait",
    },
  ])("exposes $label rather than inventing one", async ({ details }) => {
    answerHistory(
      {
        success: false,
        error: {
          code: "CHAIN_RATE_LIMITED",
          message: "Too many requests",
          details,
        },
      },
      429,
    );

    const failure = await failureOf(() =>
      createChainQueryPort().history(ADDRESS),
    );

    expect(failure.code).toBe("CHAIN_RATE_LIMITED");
    expect(failure.retryAfterMs).toBeUndefined();
  });

  it("maps an unknown envelope code to the query code", async () => {
    answerHistory(
      {
        success: false,
        error: { code: "VALIDATION_ERROR", message: "Invalid chain query" },
      },
      400,
    );

    const failure = await failureOf(() =>
      createChainQueryPort().history(ADDRESS),
    );

    expect(failure.code).toBe("CHAIN_QUERY_FAILED");
  });

  it("maps a rejected request to unreachable", async () => {
    server.use(http.get("*/api/v1/chain/utxos", () => HttpResponse.error()));

    const failure = await failureOf(() =>
      createChainQueryPort().utxos(ADDRESS),
    );

    expect(failure.code).toBe("CHAIN_RELAY_UNREACHABLE");
  });

  it("maps an unreadable body to unreachable", async () => {
    server.use(
      http.get(
        "*/api/v1/chain/history",
        () => new HttpResponse("<html>not json</html>", { status: 502 }),
      ),
    );

    const failure = await failureOf(() =>
      createChainQueryPort().history(ADDRESS),
    );

    expect(failure.code).toBe("CHAIN_RELAY_UNREACHABLE");
  });
});

const SPEND_TXID = "d".repeat(64);

const answerOutspend = (body: Record<string, unknown>, status = 200): void => {
  server.use(
    http.get("*/api/v1/chain/outspend", () =>
      HttpResponse.json(body, { status }),
    ),
  );
};

const answerTransaction = (
  body: Record<string, unknown>,
  status = 200,
): void => {
  server.use(
    http.get("*/api/v1/chain/transaction", () =>
      HttpResponse.json(body, { status }),
    ),
  );
};

describe("the chain-query adapter's spend reads", () => {
  it("C16 — reads an unspent outpoint", async () => {
    answerOutspend({ success: true, data: { spent: false } });

    await expect(
      createChainQueryPort().outspend(SPEND_TXID, 0),
    ).resolves.toEqual({ spent: false });
  });

  it("C16 — converts a confirmed spend's block time to milliseconds", async () => {
    answerOutspend({
      success: true,
      data: {
        spent: true,
        txid: "spending-txid",
        vin: 1,
        status: {
          block_height: 800_010,
          block_hash: "hash",
          block_time: 1_700_000_060,
        },
      },
    });

    await expect(
      createChainQueryPort().outspend(SPEND_TXID, 0),
    ).resolves.toEqual({
      spent: true,
      txid: "spending-txid",
      vin: 1,
      blockHeight: 800_010,
      blockTime: 1_700_000_060_000,
    });
  });

  it("C16 — keeps an unconfirmed spend unconfirmed", async () => {
    answerOutspend({
      success: true,
      data: {
        spent: true,
        txid: "spending-txid",
        vin: 0,
        status: { block_height: null, block_hash: null, block_time: null },
      },
    });

    await expect(
      createChainQueryPort().outspend(SPEND_TXID, 0),
    ).resolves.toEqual({
      spent: true,
      txid: "spending-txid",
      vin: 0,
      blockHeight: null,
      blockTime: null,
    });
  });

  it("C16 — refuses a half-confirmed spend rather than inventing a field", async () => {
    answerOutspend({
      success: true,
      data: {
        spent: true,
        txid: "spending-txid",
        vin: 0,
        status: { block_height: 800_010, block_hash: "hash", block_time: null },
      },
    });

    const failure = await failureOf(() =>
      createChainQueryPort().outspend(SPEND_TXID, 0),
    );

    expect(failure.code).toBe("CHAIN_UPSTREAM_INVALID_PAYLOAD");
  });

  it("C16 — reads a transaction's fee", async () => {
    answerTransaction({
      success: true,
      data: {
        txid: SPEND_TXID,
        fee: 1_000,
        status: { block_height: null, block_hash: null, block_time: null },
      },
    });

    await expect(
      createChainQueryPort().transaction(SPEND_TXID),
    ).resolves.toEqual({ feeSats: 1_000 });
  });

  it("C17 — carries the relay's transaction-not-found code", async () => {
    answerTransaction(
      {
        success: false,
        error: {
          code: "CHAIN_TRANSACTION_NOT_FOUND",
          message: "The chain service does not know a transaction",
        },
      },
      502,
    );

    const failure = await failureOf(() =>
      createChainQueryPort().transaction(SPEND_TXID),
    );

    expect(failure.code).toBe("CHAIN_TRANSACTION_NOT_FOUND");
  });
});
