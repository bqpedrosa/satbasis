import { HttpResponse, http } from "msw";
import { describe, expect, it } from "vitest";
import { ChainQueryFailure } from "@/lib/chain";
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

const answerUtxos = (body: Record<string, unknown>, status = 200): void => {
  server.use(
    http.get("*/api/v1/chain/utxos", () => HttpResponse.json(body, { status })),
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
  it("answers the history count for one address", async () => {
    answerHistory({ success: true, data: { transactionCount: 7 } });

    await expect(
      createChainQueryPort().transactionCount(ADDRESS),
    ).resolves.toBe(7);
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
      createChainQueryPort().transactionCount(ADDRESS),
    );

    expect(failure.code).toBe("CHAIN_RATE_LIMITED");
    expect(failure.retryAfterMs).toBeUndefined();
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
      createChainQueryPort().transactionCount(ADDRESS),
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
      createChainQueryPort().transactionCount(ADDRESS),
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
      createChainQueryPort().transactionCount(ADDRESS),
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
      createChainQueryPort().transactionCount(ADDRESS),
    );

    expect(failure.code).toBe("CHAIN_RELAY_UNREACHABLE");
  });
});
