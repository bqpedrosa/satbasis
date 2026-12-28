import type { ReconciliationRecord, StatementRecord } from "@satbasis/core";
import { makeStrikeBalance } from "@satbasis/core/fixtures";
import { act, renderHook, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useRunStrikeReconciliation } from "@/hooks";
import {
  derivePortfolioSnapshot,
  forgetSessionStrikeKey,
  QUERY_KEYS,
  rememberStrikeKey,
} from "@/lib";
import {
  listEvents,
  listGroups,
  listReconciliations,
  listStatements,
  listStrikeKeySourceIds,
  readReconciliation,
  saveReconciliation,
  saveStrikeKey,
} from "@/lib/db";
import { db } from "@/lib/db/client";
import { makePricePoint, makePriceSeries } from "@/mocks";
import { makeAcquisitionEvent, makeSource } from "../test/backup-fixtures";
import { createQueryClient, createQueryWrapper } from "../test/query-wrapper";
import {
  resetAutoRefreshStrikeReconciliationSession,
  useAutoRefreshStrikeReconciliation,
} from "./use-auto-refresh-strike-reconciliation";

vi.mock("@/lib/db", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/db")>();

  return {
    ...actual,
    listEvents: vi.fn(actual.listEvents),
    listGroups: vi.fn(actual.listGroups),
    listReconciliations: vi.fn(actual.listReconciliations),
    listStatements: vi.fn(actual.listStatements),
    listStrikeKeySourceIds: vi.fn(actual.listStrikeKeySourceIds),
    saveReconciliation: vi.fn(actual.saveReconciliation),
  };
});

const SOURCE_ID = "src_strike";
const OTHER_SOURCE_ID = "src_other_strike";
const STORED_KEY = "stored-key-for-tests-0001";
const OTHER_STORED_KEY = "other-stored-key-for-tests-0003";
const SESSION_KEY = "session-key-for-tests-0002";
const OPEN_SATS = 118_500;
const DAY_MS = 86_400_000;
const NOW = 1_760_000_000_000;
const OLD_CHECKED_AT = 1_759_000_000_000;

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

type FetchSpy = ReturnType<typeof stubHost>;

const balanceCalls = (fetchSpy: FetchSpy) =>
  fetchSpy.mock.calls.filter(([url]) => String(url).includes("/v1/balances"));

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

const seedOpen = async (sourceId: string, sats = OPEN_SATS): Promise<void> => {
  await db.events.put(
    makeAcquisitionEvent({ id: `evt_${sourceId}`, sats, sourceId }),
  );
};

const recordOf = (
  sourceId: string,
  overrides: Partial<ReconciliationRecord> = {},
): ReconciliationRecord => ({
  sourceId,
  checkedAt: Date.now() - 60_000,
  ledgerSats: OPEN_SATS,
  currentSats: OPEN_SATS,
  pendingSats: 0,
  reservedSats: 0,
  outgoingSats: 0,
  availableSats: OPEN_SATS,
  stacks: [],
  exchangeDeposits: [],
  ...overrides,
});

const seedRecord = async (
  sourceId: string,
  overrides: Partial<ReconciliationRecord> = {},
): Promise<ReconciliationRecord> => {
  const record = recordOf(sourceId, overrides);
  await db.reconciliations.put(record);

  return record;
};

const seedStatement = async (
  sourceId: string,
  importedAt: number,
  overrides: Partial<StatementRecord> = {},
): Promise<void> => {
  await db.statements.put({
    sourceId,
    fileName: "strike-statement.csv",
    format: "strike",
    importedAt,
    period: null,
    unrecognisedRows: [],
    ...overrides,
  });
};

const SETTLED_KEYS = [
  QUERY_KEYS.strikeKeys.all,
  QUERY_KEYS.sources.all,
  QUERY_KEYS.ledger.allEvents,
  QUERY_KEYS.ledger.groups,
  QUERY_KEYS.reconciliations.all,
  QUERY_KEYS.statements.all,
] as const;

const renderAuto = (queryClient = createQueryClient()) => ({
  ...renderHook(() => useAutoRefreshStrikeReconciliation(), {
    wrapper: createQueryWrapper(queryClient),
  }),
  queryClient,
});

const waitSettled = async (
  queryClient: ReturnType<typeof createQueryClient>,
): Promise<void> => {
  await waitFor(() => {
    for (const queryKey of SETTLED_KEYS) {
      expect(queryClient.getQueryState(queryKey)?.status).toBe("success");
    }
  });
};

const flushEffects = async (): Promise<void> => {
  await act(async () => {
    await new Promise<void>((resolve) => {
      setTimeout(resolve, 0);
    });
  });
};

const waitForBalances = async (
  fetchSpy: FetchSpy,
  count: number,
): Promise<void> => {
  await waitFor(() => {
    expect(balanceCalls(fetchSpy)).toHaveLength(count);
  });
};

const storeCounts = async () => ({
  events: await db.events.count(),
  deposits: await db.deposits.count(),
  sources: await db.sources.count(),
  strikeKeys: await db["strike-keys"].count(),
  statements: await db.statements.count(),
  groups: await db["transfer-groups"].count(),
  utxos: await db.utxos.count(),
});

const changeStatements = async (
  queryClient: ReturnType<typeof createQueryClient>,
  sourceId: string,
  importedAt: number,
  overrides: Partial<StatementRecord> = {},
): Promise<void> => {
  await seedStatement(sourceId, importedAt, overrides);
  await act(async () => {
    await queryClient.invalidateQueries({
      queryKey: QUERY_KEYS.statements.all,
    });
  });
};

const warningKinds = async (sourceId: string): Promise<string[]> => {
  const snapshot = derivePortfolioSnapshot(
    {
      events: await db.events.toArray(),
      prices: makePriceSeries({
        points: [
          makePricePoint(1_690_000_000_000, 40_000),
          makePricePoint(Date.now() + 1_000, 60_000),
        ],
        spotTimestamp: Date.now() + 1_000,
      }),
      groups: await db["transfer-groups"].toArray(),
      sources: [makeSource({ id: sourceId, kind: "strike", label: "Strike" })],
      reconciliations: await db.reconciliations.toArray(),
      statements: await db.statements.toArray(),
      chainState: [],
      unlinkedOutputs: [],
    },
    Date.now(),
  );

  return snapshot.warnings.map((warning) => warning.kind);
};

const expectNoCallWithBlockedInput = async (
  queryKey: (typeof SETTLED_KEYS)[number],
  mode: "pending" | "error",
  block: () => void,
): Promise<void> => {
  resetAutoRefreshStrikeReconciliationSession();
  block();
  const fetchSpy = stubHost();
  const rendered = renderAuto();

  if (mode === "error") {
    await waitFor(() => {
      expect(rendered.queryClient.getQueryState(queryKey)?.status).toBe(
        "error",
      );
    });
  } else {
    await waitFor(() => {
      for (const key of SETTLED_KEYS) {
        if (JSON.stringify(key) !== JSON.stringify(queryKey)) {
          expect(rendered.queryClient.getQueryState(key)?.status).toBe(
            "success",
          );
        }
      }
    });
  }
  await flushEffects();
  expect(balanceCalls(fetchSpy)).toHaveLength(0);
  rendered.unmount();
};

beforeEach(async () => {
  await clearEveryStore();
  resetAutoRefreshStrikeReconciliationSession();
  forgetSessionStrikeKey(SOURCE_ID);
  forgetSessionStrikeKey(OTHER_SOURCE_ID);
  await seedOpen(SOURCE_ID);
});

afterEach(async () => {
  vi.unstubAllGlobals();
  vi.clearAllMocks();
  resetAutoRefreshStrikeReconciliationSession();
  forgetSessionStrikeKey(SOURCE_ID);
  forgetSessionStrikeKey(OTHER_SOURCE_ID);
  await clearEveryStore();
});

describe("useAutoRefreshStrikeReconciliation", () => {
  it("refreshes once when the record is missing and a stored key exists", async () => {
    await saveStrikeKey(SOURCE_ID, STORED_KEY);
    const fetchSpy = stubHost();
    const first = renderAuto();

    await waitForBalances(fetchSpy, 1);
    await waitFor(async () => {
      expect(await readReconciliation(SOURCE_ID)).toMatchObject({
        sourceId: SOURCE_ID,
        ledgerSats: OPEN_SATS,
      });
    });
    expect(balanceCalls(fetchSpy)[0]?.[1]?.headers).toEqual({
      authorization: `Bearer ${STORED_KEY}`,
    });
    expect(
      JSON.stringify(
        first.queryClient
          .getQueryCache()
          .getAll()
          .map((query) => [query.queryKey, query.state.data]),
      ),
    ).not.toContain(STORED_KEY);
    first.unmount();

    const second = renderAuto(first.queryClient);
    await waitSettled(second.queryClient);
    await flushEffects();
    expect(balanceCalls(fetchSpy)).toHaveLength(1);
    second.unmount();
  });

  it("makes no call without a stored key, with a fresh record, or a second time within 24h", async () => {
    rememberStrikeKey(SOURCE_ID, SESSION_KEY);
    const fetchSpy = stubHost();
    const sessionOnly = renderAuto();
    await waitSettled(sessionOnly.queryClient);
    await flushEffects();
    expect(balanceCalls(fetchSpy)).toHaveLength(0);
    sessionOnly.unmount();
    forgetSessionStrikeKey(SOURCE_ID);

    await saveStrikeKey(SOURCE_ID, STORED_KEY);
    await seedRecord(SOURCE_ID);
    const fresh = renderAuto();
    await waitSettled(fresh.queryClient);
    await flushEffects();
    expect(balanceCalls(fetchSpy)).toHaveLength(0);
    fresh.unmount();

    await db.reconciliations.clear();
    resetAutoRefreshStrikeReconciliationSession();
    const landed = renderAuto();
    await waitForBalances(fetchSpy, 1);
    await waitFor(async () => {
      expect(await readReconciliation(SOURCE_ID)).not.toBeNull();
    });
    landed.unmount();

    resetAutoRefreshStrikeReconciliationSession();
    const reloaded = renderAuto();
    await waitSettled(reloaded.queryClient);
    await flushEffects();
    expect(balanceCalls(fetchSpy)).toHaveLength(1);
    reloaded.unmount();
  });

  it("reads exactly 24h and a future checkedAt as fresh and refreshes only after 24h", async () => {
    await saveStrikeKey(SOURCE_ID, STORED_KEY);
    const fetchSpy = stubHost();
    const nowSpy = vi.spyOn(Date, "now").mockReturnValue(NOW);

    try {
      await seedRecord(SOURCE_ID, { checkedAt: NOW - DAY_MS });
      const exact = renderAuto();
      await waitSettled(exact.queryClient);
      await flushEffects();
      expect(balanceCalls(fetchSpy)).toHaveLength(0);
      exact.unmount();

      await seedRecord(SOURCE_ID, { checkedAt: NOW + 1_000 });
      resetAutoRefreshStrikeReconciliationSession();
      const future = renderAuto();
      await waitSettled(future.queryClient);
      await flushEffects();
      expect(balanceCalls(fetchSpy)).toHaveLength(0);
      future.unmount();

      await seedRecord(SOURCE_ID, { checkedAt: NOW - DAY_MS - 1 });
      resetAutoRefreshStrikeReconciliationSession();
      const stale = renderAuto();
      await waitForBalances(fetchSpy, 1);
      stale.unmount();
    } finally {
      nowSpy.mockRestore();
    }
  });

  it("refreshes a dormant record inside 24h on a ledger mismatch but not a statement landing alone", async () => {
    await saveStrikeKey(SOURCE_ID, STORED_KEY);
    const fetchSpy = stubHost();

    await seedRecord(SOURCE_ID, { ledgerSats: 1 });
    const mismatched = renderAuto();
    await waitForBalances(fetchSpy, 1);
    mismatched.unmount();

    const fresh = await seedRecord(SOURCE_ID);
    resetAutoRefreshStrikeReconciliationSession();
    await seedStatement(SOURCE_ID, fresh.checkedAt + 1);
    const landed = renderAuto();
    await waitSettled(landed.queryClient);
    await flushEffects();
    expect(balanceCalls(fetchSpy)).toHaveLength(1);
    landed.unmount();
  });

  const expectRecordKeptAfterRefusal = async (
    balances: HostAnswer,
  ): Promise<FetchSpy> => {
    const seeded = await seedRecord(SOURCE_ID, {
      checkedAt: OLD_CHECKED_AT,
    });
    const fetchSpy = stubHost({ balances });
    const rendered = renderAuto();
    await waitForBalances(fetchSpy, 1);
    await waitSettled(rendered.queryClient);
    await flushEffects();
    expect(await readReconciliation(SOURCE_ID)).toEqual(seeded);
    rendered.unmount();
    resetAutoRefreshStrikeReconciliationSession();

    return fetchSpy;
  };

  it("keeps the last record and date when the host refuses", async () => {
    await saveStrikeKey(SOURCE_ID, STORED_KEY);
    await expectRecordKeptAfterRefusal({ status: 401, body: {} });
  });

  it("keeps the last record and date on rate limit, unreachable and unusable answers", async () => {
    await saveStrikeKey(SOURCE_ID, STORED_KEY);
    await expectRecordKeptAfterRefusal({ status: 429, body: {} });
    await expectRecordKeptAfterRefusal("reject");
    await expectRecordKeptAfterRefusal({
      status: 200,
      body: { rows: [BTC_ROW] },
    });
    await expectRecordKeptAfterRefusal({ status: 403, body: {} });
  });

  it("keeps the last record when the record write itself fails", async () => {
    await saveStrikeKey(SOURCE_ID, STORED_KEY);
    const seeded = await seedRecord(SOURCE_ID, {
      checkedAt: OLD_CHECKED_AT,
    });
    vi.mocked(saveReconciliation).mockRejectedValueOnce(
      new Error("quota exceeded"),
    );
    const fetchSpy = stubHost();
    const first = renderAuto();
    await waitForBalances(fetchSpy, 1);
    await waitFor(() => {
      expect(fetchSpy.mock.calls.length).toBeGreaterThanOrEqual(2);
    });
    await flushEffects();
    expect(await readReconciliation(SOURCE_ID)).toEqual(seeded);
    first.unmount();

    const second = renderAuto(first.queryClient);
    await waitSettled(second.queryClient);
    await flushEffects();
    expect(balanceCalls(fetchSpy)).toHaveLength(1);
    expect(await readReconciliation(SOURCE_ID)).toEqual(seeded);
    second.unmount();
  });

  it("evaluates each stored-key source against its own record", async () => {
    await saveStrikeKey(SOURCE_ID, STORED_KEY);
    await saveStrikeKey(OTHER_SOURCE_ID, OTHER_STORED_KEY);
    await seedOpen(OTHER_SOURCE_ID, 50_000);
    const fresh = await seedRecord(SOURCE_ID);
    const fetchSpy = stubHost();
    const rendered = renderAuto();

    await waitForBalances(fetchSpy, 1);
    await waitFor(async () => {
      expect(await readReconciliation(OTHER_SOURCE_ID)).not.toBeNull();
    });
    expect(balanceCalls(fetchSpy)[0]?.[1]?.headers).toEqual({
      authorization: `Bearer ${OTHER_STORED_KEY}`,
    });
    expect(await readReconciliation(SOURCE_ID)).toEqual(fresh);
    rendered.unmount();
  });

  it("makes no call while the stored-key ids, record, statements or dormancy inputs are loading", async () => {
    await saveStrikeKey(SOURCE_ID, STORED_KEY);
    await expectNoCallWithBlockedInput(
      QUERY_KEYS.strikeKeys.all,
      "pending",
      () => {
        vi.mocked(listStrikeKeySourceIds).mockImplementationOnce(
          () => new Promise<never>(() => undefined),
        );
      },
    );
    await expectNoCallWithBlockedInput(
      QUERY_KEYS.reconciliations.all,
      "pending",
      () => {
        vi.mocked(listReconciliations).mockImplementationOnce(
          () => new Promise<never>(() => undefined),
        );
      },
    );
    await expectNoCallWithBlockedInput(
      QUERY_KEYS.ledger.allEvents,
      "pending",
      () => {
        vi.mocked(listEvents).mockImplementationOnce(
          () => new Promise<never>(() => undefined),
        );
      },
    );
    await expectNoCallWithBlockedInput(
      QUERY_KEYS.ledger.groups,
      "pending",
      () => {
        vi.mocked(listGroups).mockImplementationOnce(
          () => new Promise<never>(() => undefined),
        );
      },
    );
    await expectNoCallWithBlockedInput(
      QUERY_KEYS.statements.all,
      "pending",
      () => {
        vi.mocked(listStatements).mockImplementationOnce(
          () => new Promise<never>(() => undefined),
        );
      },
    );
  });

  it("makes no call when the stored-key ids, record, statements or dormancy inputs have failed to load", async () => {
    await saveStrikeKey(SOURCE_ID, STORED_KEY);
    await expectNoCallWithBlockedInput(
      QUERY_KEYS.strikeKeys.all,
      "error",
      () => {
        vi.mocked(listStrikeKeySourceIds).mockRejectedValueOnce(
          new Error("stored-key ids unreadable"),
        );
      },
    );
    await expectNoCallWithBlockedInput(
      QUERY_KEYS.reconciliations.all,
      "error",
      () => {
        vi.mocked(listReconciliations).mockRejectedValueOnce(
          new Error("record unreadable"),
        );
      },
    );
    await expectNoCallWithBlockedInput(
      QUERY_KEYS.ledger.allEvents,
      "error",
      () => {
        vi.mocked(listEvents).mockRejectedValueOnce(
          new Error("events unreadable"),
        );
      },
    );
    await expectNoCallWithBlockedInput(
      QUERY_KEYS.ledger.groups,
      "error",
      () => {
        vi.mocked(listGroups).mockRejectedValueOnce(
          new Error("groups unreadable"),
        );
      },
    );
    await expectNoCallWithBlockedInput(
      QUERY_KEYS.statements.all,
      "error",
      () => {
        vi.mocked(listStatements).mockRejectedValueOnce(
          new Error("statements unreadable"),
        );
      },
    );
  });

  it("does not let a session-only key enable the automatic path and keeps it out of the cache", async () => {
    rememberStrikeKey(SOURCE_ID, SESSION_KEY);
    const fetchSpy = stubHost();
    const rendered = renderAuto();
    await waitSettled(rendered.queryClient);
    await flushEffects();

    expect(balanceCalls(fetchSpy)).toHaveLength(0);
    expect(
      JSON.stringify(
        rendered.queryClient
          .getQueryCache()
          .getAll()
          .map((query) => [query.queryKey, query.state.data]),
      ),
    ).not.toContain(SESSION_KEY);
    rendered.unmount();
  });

  it("leaves the manual check working with stored and session-only keys after an automatic attempt", async () => {
    await saveStrikeKey(SOURCE_ID, STORED_KEY);
    const refusedFetch = stubHost({ balances: { status: 401, body: {} } });
    const automatic = renderAuto();
    await waitForBalances(refusedFetch, 1);
    automatic.unmount();

    const okFetch = stubHost();
    const manualClient = createQueryClient();
    const { result, unmount } = renderHook(() => useRunStrikeReconciliation(), {
      wrapper: createQueryWrapper(manualClient),
    });
    await expect(
      result.current.mutateAsync({ sourceId: SOURCE_ID }),
    ).resolves.toMatchObject({
      ok: true,
      stored: true,
    });
    expect(balanceCalls(okFetch)).toHaveLength(1);
    unmount();

    await db["strike-keys"].clear();
    rememberStrikeKey(SOURCE_ID, SESSION_KEY);
    resetAutoRefreshStrikeReconciliationSession();
    const sessionFetch = stubHost();
    const sessionOnly = renderAuto();
    await waitSettled(sessionOnly.queryClient);
    await flushEffects();
    expect(balanceCalls(sessionFetch)).toHaveLength(0);
    sessionOnly.unmount();

    const secondManual = renderHook(() => useRunStrikeReconciliation(), {
      wrapper: createQueryWrapper(createQueryClient()),
    });
    await expect(
      secondManual.result.current.mutateAsync({ sourceId: SOURCE_ID }),
    ).resolves.toMatchObject({ ok: true, stored: true });
    expect(balanceCalls(sessionFetch)[0]?.[1]?.headers).toEqual({
      authorization: `Bearer ${SESSION_KEY}`,
    });
    secondManual.unmount();
  });

  it("replaces only the source's reconciliation row when a refresh lands", async () => {
    await saveStrikeKey(SOURCE_ID, STORED_KEY);
    const before = await storeCounts();
    stubHost();
    const rendered = renderAuto();

    await waitFor(async () => {
      expect(await readReconciliation(SOURCE_ID)).toMatchObject({
        ledgerSats: OPEN_SATS,
        currentSats: OPEN_SATS,
      });
    });
    expect(await storeCounts()).toEqual(before);
    expect(await db.reconciliations.count()).toBe(1);
    rendered.unmount();
  });

  it("retries once when a source's statement set changes and does not loop on an unchanged set", async () => {
    await saveStrikeKey(SOURCE_ID, STORED_KEY);
    await seedRecord(SOURCE_ID, { checkedAt: OLD_CHECKED_AT });
    const fetchSpy = stubHost({ balances: { status: 401, body: {} } });
    const first = renderAuto();

    await waitForBalances(fetchSpy, 1);
    await flushEffects();
    first.unmount();

    const second = renderAuto(first.queryClient);
    await waitSettled(second.queryClient);
    await flushEffects();
    expect(balanceCalls(fetchSpy)).toHaveLength(1);

    await changeStatements(second.queryClient, SOURCE_ID, NOW);
    await waitForBalances(fetchSpy, 2);
    await act(async () => {
      await second.queryClient.invalidateQueries({
        queryKey: QUERY_KEYS.reconciliations.all,
      });
    });
    await flushEffects();
    expect(balanceCalls(fetchSpy)).toHaveLength(2);

    await changeStatements(second.queryClient, SOURCE_ID, NOW + 1);
    await waitForBalances(fetchSpy, 3);
    await changeStatements(second.queryClient, SOURCE_ID, NOW + 2, {
      fileName: "other-statement.csv",
    });
    await waitForBalances(fetchSpy, 4);
    second.unmount();

    const third = renderAuto(second.queryClient);
    await waitSettled(third.queryClient);
    await flushEffects();
    expect(balanceCalls(fetchSpy)).toHaveLength(4);
    third.unmount();
  });

  it("does not retry after another source's statement changes but does after its own", async () => {
    await saveStrikeKey(SOURCE_ID, STORED_KEY);
    await seedRecord(SOURCE_ID, { checkedAt: OLD_CHECKED_AT });
    const fetchSpy = stubHost({ balances: { status: 401, body: {} } });
    const rendered = renderAuto();

    await waitForBalances(fetchSpy, 1);
    await flushEffects();
    await changeStatements(rendered.queryClient, OTHER_SOURCE_ID, NOW);
    await flushEffects();
    expect(balanceCalls(fetchSpy)).toHaveLength(1);

    await changeStatements(rendered.queryClient, SOURCE_ID, NOW + 1);
    await waitForBalances(fetchSpy, 2);
    rendered.unmount();
  });

  it("replaces the record and clears the stale warning after a statement change succeeds", async () => {
    await saveStrikeKey(SOURCE_ID, STORED_KEY);
    const seeded = await seedRecord(SOURCE_ID, {
      checkedAt: OLD_CHECKED_AT,
      ledgerSats: 1,
      currentSats: 0,
      availableSats: 0,
    });
    expect(await warningKinds(SOURCE_ID)).toContain("statementLagStale");
    const refusedFetch = stubHost({ balances: { status: 401, body: {} } });
    const first = renderAuto();

    await waitForBalances(refusedFetch, 1);
    await flushEffects();
    expect(await readReconciliation(SOURCE_ID)).toEqual(seeded);
    first.unmount();

    const fetchSpy = stubHost();
    const retried = renderAuto(first.queryClient);
    await waitSettled(retried.queryClient);
    await flushEffects();
    expect(balanceCalls(fetchSpy)).toHaveLength(0);

    await changeStatements(retried.queryClient, SOURCE_ID, NOW);
    await waitForBalances(fetchSpy, 1);
    await waitFor(async () => {
      const stored = await readReconciliation(SOURCE_ID);

      expect(stored).toMatchObject({ ledgerSats: OPEN_SATS });
      expect(stored?.checkedAt ?? 0).toBeGreaterThan(seeded.checkedAt);
    });
    expect(await warningKinds(SOURCE_ID)).not.toContain("statementLagStale");
    retried.unmount();
  });

  it("keeps the stored record and stale warning when a retry after a statement change is refused", async () => {
    await saveStrikeKey(SOURCE_ID, STORED_KEY);
    const seeded = await seedRecord(SOURCE_ID, {
      checkedAt: OLD_CHECKED_AT,
      ledgerSats: 1,
      currentSats: 0,
      availableSats: 0,
    });
    const fetchSpy = stubHost({ balances: { status: 401, body: {} } });
    const rendered = renderAuto();

    await waitForBalances(fetchSpy, 1);
    await flushEffects();
    await changeStatements(rendered.queryClient, SOURCE_ID, NOW);
    await waitForBalances(fetchSpy, 2);
    await flushEffects();
    expect(await readReconciliation(SOURCE_ID)).toEqual(seeded);
    expect(await warningKinds(SOURCE_ID)).toContain("statementLagStale");
    rendered.unmount();

    const second = renderAuto(rendered.queryClient);
    await waitSettled(second.queryClient);
    await flushEffects();
    expect(balanceCalls(fetchSpy)).toHaveLength(2);
    second.unmount();
  });

  it("makes no second call after a statement change while the record stays fresh", async () => {
    await saveStrikeKey(SOURCE_ID, STORED_KEY);
    const fetchSpy = stubHost();
    const rendered = renderAuto();

    await waitForBalances(fetchSpy, 1);
    await waitFor(async () => {
      expect(await readReconciliation(SOURCE_ID)).not.toBeNull();
    });
    await changeStatements(rendered.queryClient, SOURCE_ID, NOW);
    await flushEffects();
    expect(balanceCalls(fetchSpy)).toHaveLength(1);
    rendered.unmount();
  });
});
