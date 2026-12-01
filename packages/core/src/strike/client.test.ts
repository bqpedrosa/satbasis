import { describe, expect, it, vi } from "vitest";
import { makeStrikeBalance, makeStrikeDepositItem } from "../fixtures";
import { createStrikeClient, type StrikeTransport } from "./index";

const ORIGIN = "https://api.strike.me";
const KEY = "strike-test-key-0001";

const BTC_ROW = makeStrikeBalance();

const USD_ROW = {
  currency: "USD",
  current: "0.00",
  pending: "0.00",
  outgoing: "0.00",
  reserved: "0.00",
  available: "0.00",
  total: "0.00",
};

const deposit = (id: string) => makeStrikeDepositItem({ id });

const page = (ids: readonly string[]) => ({
  items: ids.map(deposit),
  count: ids.length,
  isCountUnknown: false,
});

const answerFor = (pages: readonly unknown[]): StrikeTransport => {
  let call = 0;

  return async () => {
    const body = pages[call];
    call += 1;

    return { status: 200, body };
  };
};

describe("createStrikeClient", () => {
  it("reads both routes through the transport it is handed", async () => {
    const transport = vi.fn<StrikeTransport>(async (request) => ({
      status: 200,
      body: request.url.includes("/v1/balances")
        ? [BTC_ROW, USD_ROW]
        : page([]),
    }));
    const client = createStrikeClient({ transport });

    const balances = await client.readBalances(ORIGIN, KEY);
    const deposits = await client.readDeposits(ORIGIN, KEY);

    expect(balances.data).toEqual([BTC_ROW, USD_ROW]);
    expect(deposits.data).toEqual([]);
    expect(transport.mock.calls.map(([request]) => request.url)).toEqual([
      `${ORIGIN}/v1/balances`,
      `${ORIGIN}/v1/deposits?$skip=0&$top=100`,
    ]);
    expect(transport.mock.calls[0]?.[0].headers).toEqual({
      authorization: `Bearer ${KEY}`,
    });
  });

  it("pages deposits until a page is empty", async () => {
    const transport = vi.fn<StrikeTransport>(
      answerFor([page(["a", "b"]), page(["c"]), page([])]),
    );
    const client = createStrikeClient({ transport });

    const answer = await client.readDeposits(ORIGIN, KEY);

    expect(answer).toEqual({
      status: 200,
      data: [deposit("a"), deposit("b"), deposit("c")],
    });
    expect(transport.mock.calls.map(([request]) => request.url)).toEqual([
      `${ORIGIN}/v1/deposits?$skip=0&$top=100`,
      `${ORIGIN}/v1/deposits?$skip=2&$top=100`,
      `${ORIGIN}/v1/deposits?$skip=3&$top=100`,
    ]);
  });

  it("ends a read whose page repeats the previous page's items", async () => {
    const transport = vi.fn<StrikeTransport>(
      answerFor([page(["a", "b"]), page(["a", "b"]), page([])]),
    );
    const client = createStrikeClient({ transport });

    const answer = await client.readDeposits(ORIGIN, KEY);

    expect(answer.data).toEqual([deposit("a"), deposit("b")]);
    expect(transport).toHaveBeenCalledTimes(2);
  });

  it("reads a refusal as a status and no data", async () => {
    const transport: StrikeTransport = async () => ({
      status: 401,
      body: {
        data: {
          status: 401,
          code: "UNAUTHORIZED",
          message: "Invalid or unspecified identity.",
        },
      },
    });
    const client = createStrikeClient({ transport });

    expect(await client.readBalances(ORIGIN, KEY)).toEqual({
      status: 401,
      data: null,
    });
    expect(await client.readDeposits(ORIGIN, KEY)).toEqual({
      status: 401,
      data: null,
    });
  });

  it("reads a body the schema refuses as no data", async () => {
    const transport: StrikeTransport = async () => ({
      status: 200,
      body: { data: [BTC_ROW] },
    });
    const client = createStrikeClient({ transport });

    expect((await client.readBalances(ORIGIN, KEY)).data).toBeNull();
  });

  it("lets a rejected request reach the caller", async () => {
    const transport: StrikeTransport = async () => {
      throw new TypeError("Failed to fetch");
    };
    const client = createStrikeClient({ transport });

    await expect(client.readBalances(ORIGIN, KEY)).rejects.toThrow(
      "Failed to fetch",
    );
  });
});
