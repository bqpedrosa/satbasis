import { renderHook } from "@testing-library/react";
import { makeStrikeBalance } from "@zk-sats/core/fixtures";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { forgetSessionStrikeKey, QUERY_KEYS, rememberStrikeKey } from "@/lib";
import {
  readReconciliation,
  saveReconciliation,
  saveStrikeKey,
} from "@/lib/db";
import { db } from "@/lib/db/client";
import { makeAcquisitionEvent, makeDeposit } from "../test/backup-fixtures";
import { createQueryClient, createQueryWrapper } from "../test/query-wrapper";
import {
  type ReconciliationRun,
  useRunStrikeReconciliation,
} from "./use-run-strike-reconciliation";

vi.mock("@/lib/db", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/db")>();

  return { ...actual, saveReconciliation: vi.fn(actual.saveReconciliation) };
});

const SOURCE_ID = "src_strike";
const STORED_KEY = "stored-key-for-tests-0001";
const SESSION_KEY = "session-key-for-tests-0002";

const BTC_ROW = makeStrikeBalance();

const EMPTY_DEPOSITS = { items: [], count: 0, isCountUnknown: false };

type HostAnswer = { status: number; body: unknown } | "reject";

const stubHost = ({
  balances = { status: 200, body: [BTC_ROW] },
  deposits = { status: 200, body: EMPTY_DEPOSITS },
}: {
  balances?: HostAnswer;
  deposits?: HostAnswer;
} = {}) => {
  const fetchSpy = vi.fn(
    async (url: string | URL | Request, _init?: RequestInit) => {
      const answer = String(url).includes("/v1/balances") ? balances : deposits;

      if (answer === "reject") {
        throw new TypeError("Failed to fetch");
      }

      return {
        status: answer.status,
        json: async () => answer.body,
      } as unknown as Response;
    },
  );

  vi.stubGlobal("fetch", fetchSpy);

  return fetchSpy;
};

const clearEveryStore = async (): Promise<void> => {
  await db.events.clear();
  await db.deposits.clear();
  await db.sources.clear();
  await db["strike-keys"].clear();
  await db.addresses.clear();
  await db.utxos.clear();
  await db["transfer-groups"].clear();
  await db["deleted-events"].clear();
  await db.statements.clear();
  await db.reconciliations.clear();
};

const runCheck = async (queryClient = createQueryClient()) => {
  const { result } = renderHook(() => useRunStrikeReconciliation(), {
    wrapper: createQueryWrapper(queryClient),
  });
  const data: ReconciliationRun = await result.current.mutateAsync({
    sourceId: SOURCE_ID,
  });

  return data;
};

beforeEach(async () => {
  await clearEveryStore();
  forgetSessionStrikeKey(SOURCE_ID);
  await db.events.put(
    makeAcquisitionEvent({
      id: "evt_open",
      sats: 118_500,
      sourceId: SOURCE_ID,
    }),
  );
});

afterEach(async () => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  forgetSessionStrikeKey(SOURCE_ID);
  await clearEveryStore();
});

describe("useRunStrikeReconciliation", () => {
  it("writes the reconciliation row and no other row when the host answers", async () => {
    await saveStrikeKey(SOURCE_ID, STORED_KEY);
    const before = {
      events: await db.events.count(),
      deposits: await db.deposits.count(),
      sources: await db.sources.count(),
      strikeKeys: await db["strike-keys"].count(),
      statements: await db.statements.count(),
      groups: await db["transfer-groups"].count(),
      utxos: await db.utxos.count(),
    };
    stubHost();

    const data = await runCheck();

    expect(data).toMatchObject({
      ok: true,
      stored: true,
      record: {
        sourceId: SOURCE_ID,
        ledgerSats: 118_500,
        currentSats: 118_500,
        exchangeDeposits: [],
      },
    });
    expect(await db.reconciliations.count()).toBe(1);
    expect(await readReconciliation(SOURCE_ID)).toEqual(
      data?.ok === true ? data.record : undefined,
    );
    expect({
      events: await db.events.count(),
      deposits: await db.deposits.count(),
      sources: await db.sources.count(),
      strikeKeys: await db["strike-keys"].count(),
      statements: await db.statements.count(),
      groups: await db["transfer-groups"].count(),
      utxos: await db.utxos.count(),
    }).toEqual(before);
  });

  it("invalidates the reconciliation key and no other once a check landed", async () => {
    await saveStrikeKey(SOURCE_ID, STORED_KEY);
    stubHost();
    const queryClient = createQueryClient();
    const invalidate = vi.spyOn(queryClient, "invalidateQueries");

    await runCheck(queryClient);

    expect(invalidate).toHaveBeenCalledWith({
      queryKey: QUERY_KEYS.reconciliations.forSource(SOURCE_ID),
    });
    expect(invalidate).not.toHaveBeenCalledWith({
      queryKey: QUERY_KEYS.ledger.all,
    });
    expect(invalidate).not.toHaveBeenCalledWith({
      queryKey: QUERY_KEYS.sources.all,
    });
  });

  it("runs with the stored key and keeps it out of the answer", async () => {
    await saveStrikeKey(SOURCE_ID, STORED_KEY);
    rememberStrikeKey(SOURCE_ID, SESSION_KEY);
    const fetchSpy = stubHost();

    const data = await runCheck();

    expect(fetchSpy.mock.calls[0]?.[1]?.headers).toEqual({
      authorization: `Bearer ${STORED_KEY}`,
    });
    expect(JSON.stringify(data)).not.toContain(STORED_KEY);
    expect(JSON.stringify(data)).not.toContain(SESSION_KEY);
  });

  it("runs with the session key when no key is stored", async () => {
    rememberStrikeKey(SOURCE_ID, SESSION_KEY);
    const fetchSpy = stubHost();

    const data = await runCheck();

    expect(fetchSpy).toHaveBeenCalled();
    expect(fetchSpy.mock.calls[0]?.[1]?.headers).toEqual({
      authorization: `Bearer ${SESSION_KEY}`,
    });
    expect(data).toMatchObject({ ok: true, stored: true });
  });

  it("states no key and calls nothing when neither source holds one", async () => {
    const fetchSpy = stubHost();

    expect(await runCheck()).toEqual({ ok: false, reason: "noKey" });
    expect(fetchSpy).not.toHaveBeenCalled();
    expect(await db.reconciliations.count()).toBe(0);
  });

  it("reads a 401 as the refusal and leaves the previous record standing", async () => {
    await saveStrikeKey(SOURCE_ID, STORED_KEY);
    await saveReconciliation({
      sourceId: SOURCE_ID,
      checkedAt: 1_759_000_000_000,
      ledgerSats: 1,
      currentSats: 1,
      pendingSats: 0,
      reservedSats: 0,
      outgoingSats: 0,
      availableSats: 1,
      stacks: [],
      exchangeDeposits: [],
    });
    stubHost({ balances: { status: 401, body: {} } });

    expect(await runCheck()).toEqual({ ok: false, reason: "refused" });
    expect((await readReconciliation(SOURCE_ID))?.checkedAt).toBe(
      1_759_000_000_000,
    );
  });

  it("reads a 429 as the rate limit", async () => {
    await saveStrikeKey(SOURCE_ID, STORED_KEY);
    stubHost({ balances: { status: 429, body: {} } });

    expect(await runCheck()).toEqual({ ok: false, reason: "rateLimited" });
    expect(await db.reconciliations.count()).toBe(0);
  });

  it("reads a rejected request as an unreachable host", async () => {
    await saveStrikeKey(SOURCE_ID, STORED_KEY);
    stubHost({ balances: "reject" });

    expect(await runCheck()).toEqual({ ok: false, reason: "unreachable" });
    expect(await db.reconciliations.count()).toBe(0);
  });

  it("reads a body it cannot use as the unusable answer", async () => {
    await saveStrikeKey(SOURCE_ID, STORED_KEY);
    stubHost({ balances: { status: 200, body: { rows: [BTC_ROW] } } });

    expect(await runCheck()).toEqual({ ok: false, reason: "unusable" });
    expect(await db.reconciliations.count()).toBe(0);
  });

  it("reads a BTC row it cannot hold as the unusable answer", async () => {
    await saveStrikeKey(SOURCE_ID, STORED_KEY);
    stubHost({
      balances: {
        status: 200,
        body: [{ ...BTC_ROW, current: "0.000000001" }],
      },
    });

    expect(await runCheck()).toEqual({ ok: false, reason: "unusable" });
  });

  it("reads a non-401 and non-429 status as the unusable answer", async () => {
    await saveStrikeKey(SOURCE_ID, STORED_KEY);
    stubHost({ balances: { status: 403, body: {} } });

    expect(await runCheck()).toEqual({ ok: false, reason: "unusable" });
    expect(await db.reconciliations.count()).toBe(0);
  });

  it("keeps the answer beside a record whose write failed", async () => {
    await saveStrikeKey(SOURCE_ID, STORED_KEY);
    await db.deposits.put(makeDeposit());
    stubHost({
      deposits: {
        status: 200,
        body: {
          items: [
            {
              id: "txn_deposit_1",
              amount: { amount: "10.00", currency: "USD" },
              fee: { amount: "0.00", currency: "USD" },
              totalAmount: { amount: "10.00", currency: "USD" },
              state: "COMPLETED",
            },
          ],
          count: 1,
          isCountUnknown: false,
        },
      },
    });
    vi.mocked(saveReconciliation).mockRejectedValueOnce(
      new Error("quota exceeded"),
    );

    const data = await runCheck();

    expect(data).toMatchObject({ ok: true, stored: false });
    expect(await db.reconciliations.count()).toBe(0);
  });
});
