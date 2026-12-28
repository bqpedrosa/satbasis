import {
  LEDGER_EVENT_ID_NAMESPACE,
  makeLedgerEventId,
  type Source,
} from "@satbasis/core";
import {
  COINBASE_CSV_EXPORT,
  DEMO_WALLET_DESCRIPTOR,
  DEMO_XPUB_DESCRIPTOR,
  makeDemoLedgerEvents,
  makeDemoSource,
  STRIKE_CSV_INFLOWS,
  STRIKE_CSV_STATEMENT,
} from "@satbasis/core/fixtures";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, renderHook } from "@testing-library/react";
import { HttpResponse, http } from "msw/http";
import type { ReactNode } from "react";
import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  type MockInstance,
  vi,
} from "vitest";
import {
  forgetPersistenceRequest,
  forgetSessionStrikeKey,
  hasAskedForPersistence,
  QUERY_KEYS,
  readSessionStrikeKey,
} from "@/lib";
import {
  chainStateRepository,
  clearChainState,
  clearSources,
  clearStrikeKeys,
  importStrikeCsv,
  ledgerRepository,
  listAddresses,
  listDeposits,
  listEvents,
  listStatements,
  listUtxos,
  readStrikeKey,
  recordDelivery,
  recordWalletReceipts,
  saveStrikeKey,
  sourceRepository,
  upsertSources,
} from "@/lib/db";
import { db } from "@/lib/db/client";
import { listSources } from "@/lib/sources-store";
import { server } from "@/mocks";
import { resetSourceStore } from "@/mocks/source-store";
import { failSecondFile, rejectsOnRead } from "../test/csv-import-failures";
import { makeUtxo, seedWallet } from "../test/wallet-fixtures";
import {
  type CsvStatementSubmission,
  useSourceIntake,
} from "./use-source-intake";

beforeEach(async () => {
  forgetPersistenceRequest();
  await ledgerRepository.clear();
  await db.deposits.clear();
  await clearSources();
  await clearStrikeKeys();
  await clearChainState();
  await db.statements.clear();
});

afterEach(async () => {
  vi.restoreAllMocks();
  await resetSourceStore();
});

const labels = async (): Promise<string[]> =>
  (await listSources()).map((source) => source.label);

const findSource = async (label: string): Promise<Source> => {
  const source = (await listSources()).find(
    (candidate) => candidate.label === label,
  );

  if (source === undefined) {
    throw new Error(`the source "${label}" was not found`);
  }

  return source;
};

const makeWrapper = () => {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });

  return {
    queryClient,
    wrapper: ({ children }: { children: ReactNode }) => (
      <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
    ),
  };
};

const renderIntake = () => {
  const { queryClient, wrapper } = makeWrapper();

  return { queryClient, ...renderHook(() => useSourceIntake(), { wrapper }) };
};

const renderIntakeWithFailingKeyWrite = () => {
  vi.spyOn(db["strike-keys"], "put").mockRejectedValueOnce(
    new Error("quota exceeded"),
  );
  const { queryClient, result } = renderIntake();
  const invalidate = vi.spyOn(queryClient, "invalidateQueries");

  return { result, invalidate };
};

const statementFile = (name: string, text: string): File =>
  new File([text], name, { type: "text/csv" });

const STRIKE_CSV_ROWS = STRIKE_CSV_STATEMENT.split("\n");
const STRIKE_HEADER_ROW = STRIKE_CSV_ROWS[0] ?? "";
const STRIKE_DEPOSIT_ROW =
  STRIKE_CSV_ROWS.find((row) => row.includes(",Deposit,")) ?? "";

const unreadableFile = (name = "unreadable.csv"): File =>
  rejectsOnRead(statementFile(name, STRIKE_CSV_STATEMENT));

const expectPartial = (
  submission: CsvStatementSubmission,
): Extract<CsvStatementSubmission, { ok: false; reason: "partial" }> => {
  if (submission.ok || submission.reason !== "partial") {
    throw new Error("the submission was not a partial refusal");
  }

  return submission;
};

const expectInvalidated = (
  invalidate: MockInstance,
  queryKey: readonly unknown[],
): void => {
  expect(invalidate).toHaveBeenCalledWith({ queryKey });
};

const expectNotInvalidated = (
  invalidate: MockInstance,
  queryKey: readonly unknown[],
): void => {
  expect(invalidate).not.toHaveBeenCalledWith({ queryKey });
};

const KEY = "fake-strike-key-for-tests";

const CONFIRMED_TXID =
  "d1d1d1d1d1d1d1d1d1d1d1d1d1d1d1d1d1d1d1d1d1d1d1d1d1d1d1d1d1d1d1d1";
const CONFIRMED_BLOCK_TIME = 1_700_000_000_000;
const CONFIRMED_VALUE_SATS = 120_000;

const SEND_TXID = "ab".repeat(32);
const SECOND_WALLET_TXID = "e2".repeat(32);
const SEND_BLOCK_TIME = Date.UTC(2026, 8, 14, 15, 14, 35);
const SEND_VALUE_SATS = 1_487_199;
const IMPORT_NOW = 1_800_000_000_000;
const COLD = { id: "src_cold", label: "Cold storage" };
const PASSPORT = { id: "src_passport", label: "Passport" };
const STRIKE_ACCOUNT = { id: "src_import", label: "Strike import" };
const COINBASE_ACCOUNT = {
  id: "src_coinbase_import",
  label: "Coinbase import",
};

const submitStatement = async (result: {
  current: ReturnType<typeof useSourceIntake>;
}) =>
  await result.current.submitStrikeCsv({
    account: null,
    files: [statementFile("a.csv", STRIKE_CSV_STATEMENT)],
    label: "Strike export",
  });

const seedWalletSources = async (): Promise<void> => {
  await upsertSources([
    makeDemoSource({ id: COLD.id, kind: "wallet", label: COLD.label }),
    makeDemoSource({
      id: PASSPORT.id,
      kind: "wallet",
      label: PASSPORT.label,
    }),
  ]);
};

describe("useSourceIntake", () => {
  it("adds a strike account once the key is accepted", async () => {
    const { result } = renderIntake();

    await act(async () => {
      const submission = await result.current.submitStrikeKey({
        apiKey: KEY,
        account: null,
        label: "Strike live",
        optIn: false,
      });

      expect(submission.ok).toBe(true);
    });

    const [source] = await listSources();

    expect(source?.kind).toBe("strike");
    expect(source?.label).toBe("Strike live");
  });

  it("asks the browser to keep storage once the first write succeeds", async () => {
    const { result } = renderIntake();

    expect(hasAskedForPersistence()).toBe(false);

    await act(async () => {
      await result.current.submitStrikeKey({
        apiKey: KEY,
        account: null,
        label: "Strike live",
        optIn: false,
      });
    });

    expect(hasAskedForPersistence()).toBe(true);
  });

  it("reports a storage refusal and asks nothing when the first write fails", async () => {
    vi.spyOn(sourceRepository, "upsertSources").mockRejectedValueOnce(
      new Error("quota exceeded"),
    );
    const { result } = renderIntake();
    const outcomes: Awaited<
      ReturnType<typeof result.current.submitStrikeKey>
    >[] = [];

    await act(async () => {
      outcomes.push(
        await result.current.submitStrikeKey({
          apiKey: KEY,
          account: null,
          label: "Strike live",
          optIn: false,
        }),
      );
    });

    expect(outcomes[0]).toEqual({ ok: false, reason: "storage" });
    expect(hasAskedForPersistence()).toBe(false);
  });

  it("discards the account it created when the key cannot be stored and frees its label", async () => {
    const { result, invalidate } = renderIntakeWithFailingKeyWrite();

    await act(async () => {
      const submission = await result.current.submitStrikeKey({
        apiKey: KEY,
        account: null,
        label: "Strike live",
        optIn: true,
      });

      expect(submission).toEqual({ ok: false, reason: "storage" });
    });

    expect(await listSources()).toEqual([]);
    expect(await db["strike-keys"].count()).toBe(0);
    expectNotInvalidated(invalidate, QUERY_KEYS.strikeKeys.all);

    await act(async () => {
      const retry = await result.current.submitStrikeKey({
        apiKey: KEY,
        account: null,
        label: "Strike live",
        optIn: true,
      });

      expect(retry.ok).toBe(true);
    });

    const [source] = await listSources();

    expect(source?.label).toBe("Strike live");
    expect(await readStrikeKey(source?.id ?? "")).toBe(KEY);
  });

  it("moves neither the key set nor the ledger when a created account's key write fails", async () => {
    const { result, invalidate } = renderIntakeWithFailingKeyWrite();

    await act(async () => {
      await result.current.submitStrikeKey({
        apiKey: KEY,
        account: null,
        label: "Strike live",
        optIn: true,
      });
    });

    expectNotInvalidated(invalidate, QUERY_KEYS.strikeKeys.all);
    expectNotInvalidated(invalidate, QUERY_KEYS.ledger.all);
    expect(await ledgerRepository.listEvents()).toEqual([]);
  });

  it("names the account and says the key was not stored when an existing account's key write fails", async () => {
    await upsertSources([
      makeDemoSource({
        id: "src_keyed",
        kind: "strike",
        label: "Strike main",
      }),
    ]);
    const account = await findSource("Strike main");
    const { result, invalidate } = renderIntakeWithFailingKeyWrite();

    await act(async () => {
      const submission = await result.current.submitStrikeKey({
        apiKey: KEY,
        account,
        label: "",
        optIn: true,
      });

      expect(submission).toEqual({
        ok: false,
        reason: "keyNotStored",
        source: account,
      });
    });

    expect(await db.sources.get(account.id)).toEqual(account);
    expect(await readStrikeKey(account.id)).toBeNull();
    expectInvalidated(invalidate, QUERY_KEYS.sources.all);
    expectNotInvalidated(invalidate, QUERY_KEYS.strikeKeys.all);
    expectNotInvalidated(invalidate, QUERY_KEYS.ledger.all);
  });

  it("never discards a stored account whatever it owns", async () => {
    const owned = makeDemoSource({
      id: "src_owned",
      kind: "strike",
      label: "Strike owned",
    });
    const stamped = makeDemoSource({
      id: "src_stamped",
      kind: "strike",
      label: "Strike stamped",
    });
    const keyed = makeDemoSource({
      id: "src_keyed",
      kind: "strike",
      label: "Strike keyed",
    });

    await upsertSources([owned, stamped, keyed]);
    await ledgerRepository.upsertEvents([
      {
        ...makeDemoLedgerEvents()[0],
        id: "evt_owned",
        sourceId: owned.id,
        sourceLabel: owned.label,
      },
    ]);
    await recordDelivery(stamped.id, IMPORT_NOW);
    await saveStrikeKey(keyed.id, KEY);
    vi.spyOn(db["strike-keys"], "put").mockRejectedValue(
      new Error("quota exceeded"),
    );
    const { result } = renderIntake();
    const seeded = {
      owned: await db.sources.get(owned.id),
      stamped: await db.sources.get(stamped.id),
      keyed: await db.sources.get(keyed.id),
    };

    for (const account of await listSources()) {
      await act(async () => {
        const submission = await result.current.submitStrikeKey({
          apiKey: KEY,
          account,
          label: "",
          optIn: true,
        });

        expect(submission).toEqual({
          ok: false,
          reason: "keyNotStored",
          source: account,
        });
      });
    }

    expect(await db.sources.get(owned.id)).toEqual(seeded.owned);
    expect(await db.sources.get(stamped.id)).toEqual(seeded.stamped);
    expect(await db.sources.get(keyed.id)).toEqual(seeded.keyed);
    expect(await readStrikeKey(keyed.id)).toBe(KEY);
    expect(await ledgerRepository.listEvents()).toHaveLength(1);
  });

  it("reports its own refusal when the account it created cannot be removed", async () => {
    vi.spyOn(db["strike-keys"], "put").mockRejectedValueOnce(
      new Error("quota exceeded"),
    );
    vi.spyOn(sourceRepository, "removeSource").mockRejectedValueOnce(
      new Error("quota exceeded"),
    );
    const { result } = renderIntake();

    await act(async () => {
      const submission = await result.current.submitStrikeKey({
        apiKey: KEY,
        account: null,
        label: "Strike live",
        optIn: true,
      });

      expect(submission).toMatchObject({
        ok: false,
        reason: "keyNotStored",
        source: { label: "Strike live" },
      });
    });

    expect(await labels()).toEqual(["Strike live"]);
    expect(await readStrikeKey((await listSources())[0]?.id ?? "")).toBeNull();

    await act(async () => {
      const retry = await result.current.submitStrikeKey({
        apiKey: KEY,
        account: null,
        label: "Strike live",
        optIn: true,
      });

      expect(retry).toEqual({
        ok: false,
        reason: "duplicateLabel",
        label: "Strike live",
      });
    });
  });

  it("invalidates no key when no source was resolved", async () => {
    await upsertSources([
      makeDemoSource({
        id: "src_taken",
        kind: "strike",
        label: "Strike main",
      }),
    ]);
    const { queryClient, result } = renderIntake();
    const invalidate = vi.spyOn(queryClient, "invalidateQueries");

    await act(async () => {
      const rejected = await result.current.submitStrikeKey({
        apiKey: "nope",
        account: null,
        label: "Strike rejected",
        optIn: true,
      });

      expect(rejected).toMatchObject({ ok: false, reason: "validation" });
    });

    await act(async () => {
      const duplicate = await result.current.submitStrikeKey({
        apiKey: KEY,
        account: null,
        label: " strike MAIN ",
        optIn: true,
      });

      expect(duplicate).toEqual({
        ok: false,
        reason: "duplicateLabel",
        label: "Strike main",
      });
    });

    vi.spyOn(sourceRepository, "upsertSources").mockRejectedValueOnce(
      new Error("quota exceeded"),
    );

    await act(async () => {
      const failed = await result.current.submitStrikeKey({
        apiKey: KEY,
        account: null,
        label: "Strike failing",
        optIn: true,
      });

      expect(failed).toEqual({ ok: false, reason: "storage" });
    });

    expectNotInvalidated(invalidate, QUERY_KEYS.sources.all);
    expectNotInvalidated(invalidate, QUERY_KEYS.strikeKeys.all);
  });

  it("reports a storage refusal when a statement cannot be stored", async () => {
    vi.spyOn(ledgerRepository, "upsertEvents").mockRejectedValueOnce(
      new Error("quota exceeded"),
    );
    const { result } = renderIntake();

    await act(async () => {
      const submission = await result.current.submitStrikeCsv({
        account: null,
        files: [statementFile("a.csv", STRIKE_CSV_STATEMENT)],
        label: "Strike export",
      });

      expect(submission).toEqual({ ok: false, reason: "storage" });
    });
  });

  it("discards the account it created when the first write fails and frees its label", async () => {
    vi.spyOn(ledgerRepository, "upsertEvents").mockRejectedValueOnce(
      new Error("quota exceeded"),
    );
    const { queryClient, result } = renderIntake();
    const invalidate = vi.spyOn(queryClient, "invalidateQueries");

    const submission = await act(async () => submitStatement(result));

    expect(submission).toEqual({ ok: false, reason: "storage" });
    expect(await listSources()).toEqual([]);
    expect(await ledgerRepository.listEvents()).toEqual([]);
    expect(invalidate).toHaveBeenCalledWith({
      queryKey: QUERY_KEYS.sources.all,
    });

    const retry = await act(async () => submitStatement(result));

    expect(retry.ok).toBe(true);
    expect((await listSources())[0]?.label).toBe("Strike export");
  });

  it("C19 — removes the statement records of the account a refusal discarded", async () => {
    await importStrikeCsv([{ fileName: "a.csv", text: STRIKE_CSV_STATEMENT }], {
      sourceId: "src_existing",
      sourceLabel: "Existing",
      now: IMPORT_NOW,
    });
    vi.spyOn(Date, "now").mockReturnValue(IMPORT_NOW);
    vi.spyOn(db.sources, "update").mockRejectedValueOnce(
      new Error("quota exceeded"),
    );
    const { result } = renderIntake();

    const submission = await act(async () => submitStatement(result));

    expect(submission).toEqual({ ok: false, reason: "storage" });
    expect(await listSources()).toEqual([]);
    expect((await listStatements()).map((record) => record.sourceId)).toEqual([
      "src_existing",
    ]);
  });

  it("leaves no account and accepts the same label when a file cannot be read", async () => {
    const { queryClient, result } = renderIntake();
    const invalidate = vi.spyOn(queryClient, "invalidateQueries");

    const submission = await act(async () =>
      result.current.submitStrikeCsv({
        account: null,
        files: [unreadableFile()],
        label: "Strike export",
      }),
    );

    expect(submission).toEqual({ ok: false, reason: "storage" });
    expect(await listSources()).toEqual([]);
    expect(invalidate).toHaveBeenCalledWith({
      queryKey: QUERY_KEYS.sources.all,
    });

    const retry = await act(async () => submitStatement(result));

    expect(retry.ok).toBe(true);
    expect(await listSources()).toHaveLength(1);
  });

  it("asks the browser for nothing when a selected account's file cannot be read", async () => {
    await upsertSources([
      makeDemoSource({
        id: "src_selected",
        kind: "strike",
        label: "Strike main",
      }),
    ]);
    const { queryClient, result } = renderIntake();
    const invalidate = vi.spyOn(queryClient, "invalidateQueries");

    const submission = await act(async () =>
      result.current.submitStrikeCsv({
        account: (await listSources())[0] ?? null,
        files: [unreadableFile()],
        label: "",
      }),
    );

    expect(submission).toEqual({ ok: false, reason: "storage" });
    expect(hasAskedForPersistence()).toBe(false);
    expect(await labels()).toEqual(["Strike main"]);
    expect(await ledgerRepository.listEvents()).toEqual([]);
    expectInvalidated(invalidate, QUERY_KEYS.sources.all);
  });

  it("keeps an account the user selected whatever the failure", async () => {
    await upsertSources([
      makeDemoSource({
        id: "src_selected",
        kind: "strike",
        label: "Strike main",
      }),
    ]);
    vi.spyOn(ledgerRepository, "upsertEvents").mockRejectedValueOnce(
      new Error("quota exceeded"),
    );
    const { result } = renderIntake();

    const submission = await act(async () =>
      result.current.submitStrikeCsv({
        account: (await listSources())[0] ?? null,
        files: [statementFile("a.csv", STRIKE_CSV_STATEMENT)],
        label: "",
      }),
    );

    expect(submission).toEqual({ ok: false, reason: "storage" });
    expect(await labels()).toEqual(["Strike main"]);
    expect(await ledgerRepository.listEvents()).toEqual([]);
  });

  it("keeps the first file and names the rest when the second of three fails", async () => {
    vi.spyOn(Date, "now").mockReturnValue(IMPORT_NOW);
    failSecondFile();
    const { queryClient, result } = renderIntake();
    const invalidate = vi.spyOn(queryClient, "invalidateQueries");

    const submission = await act(async () =>
      result.current.submitStrikeCsv({
        account: null,
        files: [
          statementFile("a.csv", STRIKE_CSV_STATEMENT),
          statementFile("b.csv", STRIKE_CSV_INFLOWS),
          statementFile("c.csv", STRIKE_CSV_INFLOWS),
        ],
        label: "Strike export",
      }),
    );
    const refusal = expectPartial(submission);

    expect(refusal.source.label).toBe("Strike export");
    expect(refusal.reports.map((report) => report.fileName)).toEqual(["a.csv"]);
    expect(refusal.reports[0]?.imported).toBe(5);
    expect(refusal.notImported).toEqual(["b.csv", "c.csv"]);
    expect(await ledgerRepository.listEvents()).toHaveLength(4);
    expect((await listSources())[0]?.lastSyncedAt).toBe(IMPORT_NOW);
    expect(invalidate).toHaveBeenCalledWith({
      queryKey: QUERY_KEYS.ledger.all,
    });
    expect(invalidate).toHaveBeenCalledWith({
      queryKey: QUERY_KEYS.sources.all,
    });
  });

  it("reports every chosen file as landed when the delivery stamp fails", async () => {
    vi.spyOn(Date, "now").mockReturnValue(IMPORT_NOW);
    vi.spyOn(db.sources, "update").mockRejectedValueOnce(
      new Error("quota exceeded"),
    );
    const { result } = renderIntake();

    const submission = await act(async () => submitStatement(result));
    const refusal = expectPartial(submission);

    expect(refusal.reports.map((report) => report.fileName)).toEqual(["a.csv"]);
    expect(refusal.notImported).toEqual([]);
    expect(await labels()).toEqual(["Strike export"]);
    expect(await ledgerRepository.listEvents()).toHaveLength(4);
  });

  it("discards the account it created when nothing landed and the delivery stamp failed", async () => {
    vi.spyOn(db.sources, "update").mockRejectedValueOnce(
      new Error("quota exceeded"),
    );
    const { queryClient, result } = renderIntake();
    const invalidate = vi.spyOn(queryClient, "invalidateQueries");

    const submission = await act(async () =>
      result.current.submitStrikeCsv({
        account: null,
        files: [statementFile("empty.csv", STRIKE_HEADER_ROW)],
        label: "Strike export",
      }),
    );

    expect(submission).toEqual({ ok: false, reason: "storage" });
    expect(await listSources()).toEqual([]);
    expect(invalidate).toHaveBeenCalledWith({
      queryKey: QUERY_KEYS.sources.all,
    });

    const retry = await act(async () => submitStatement(result));

    expect(retry.ok).toBe(true);
    expect((await listSources())[0]?.label).toBe("Strike export");
  });

  it("keeps the account and its deposit when the delivery stamp fails", async () => {
    vi.spyOn(Date, "now").mockReturnValue(IMPORT_NOW);
    vi.spyOn(db.sources, "update").mockRejectedValueOnce(
      new Error("quota exceeded"),
    );
    const { result } = renderIntake();

    const submission = await act(async () =>
      result.current.submitStrikeCsv({
        account: null,
        files: [
          statementFile(
            "deposit.csv",
            [STRIKE_HEADER_ROW, STRIKE_DEPOSIT_ROW].join("\n"),
          ),
        ],
        label: "Strike export",
      }),
    );
    const refusal = expectPartial(submission);

    expect(refusal.reports.map((report) => report.imported)).toEqual([1]);
    expect(refusal.notImported).toEqual([]);
    expect(await listDeposits()).toHaveLength(1);
    expect((await listSources())[0]?.lastSyncedAt).toBeNull();
    expect(await labels()).toEqual(["Strike export"]);
  });

  it("asks for persistence once after a partial import", async () => {
    await upsertSources([
      makeDemoSource({
        id: "src_selected",
        kind: "strike",
        label: "Strike main",
      }),
    ]);
    vi.spyOn(Date, "now").mockReturnValue(IMPORT_NOW);
    failSecondFile();
    const { queryClient, result } = renderIntake();
    const invalidate = vi.spyOn(queryClient, "invalidateQueries");

    expect(hasAskedForPersistence()).toBe(false);

    const submission = await act(async () =>
      result.current.submitStrikeCsv({
        account: (await listSources())[0] ?? null,
        files: [
          statementFile("a.csv", STRIKE_CSV_STATEMENT),
          statementFile("b.csv", STRIKE_CSV_INFLOWS),
        ],
        label: "",
      }),
    );

    expectPartial(submission);
    expect(hasAskedForPersistence()).toBe(true);
    expect((await listSources())[0]?.lastSyncedAt).toBe(IMPORT_NOW);
    expectInvalidated(invalidate, QUERY_KEYS.ledger.all);
    expectInvalidated(invalidate, QUERY_KEYS.sources.all);
  });

  it("C20 — invalidates the statements key when an import left a record behind", async () => {
    vi.spyOn(Date, "now").mockReturnValue(IMPORT_NOW);
    const { queryClient, result } = renderIntake();
    const invalidate = vi.spyOn(queryClient, "invalidateQueries");

    const submission = await act(async () => submitStatement(result));

    expect(submission.ok).toBe(true);
    expectInvalidated(invalidate, QUERY_KEYS.statements.all);
  });

  it("C20 — keeps the statements key when a refusal left a record behind", async () => {
    await upsertSources([
      makeDemoSource({
        id: "src_selected",
        kind: "strike",
        label: "Strike main",
      }),
    ]);
    vi.spyOn(Date, "now").mockReturnValue(IMPORT_NOW);
    failSecondFile();
    const { queryClient, result } = renderIntake();
    const invalidate = vi.spyOn(queryClient, "invalidateQueries");

    const submission = await act(async () =>
      result.current.submitStrikeCsv({
        account: (await listSources())[0] ?? null,
        files: [
          statementFile("a.csv", STRIKE_CSV_STATEMENT),
          statementFile("b.csv", STRIKE_CSV_INFLOWS),
        ],
        label: "",
      }),
    );

    expectPartial(submission);
    expectInvalidated(invalidate, QUERY_KEYS.statements.all);
  });

  it("C20 — moves no statements key when an import wrote no record", async () => {
    const { queryClient, result } = renderIntake();
    const invalidate = vi.spyOn(queryClient, "invalidateQueries");

    const submission = await act(async () =>
      result.current.submitStrikeCsv({
        account: null,
        files: [unreadableFile()],
        label: "Strike export",
      }),
    );

    expect(submission).toEqual({ ok: false, reason: "storage" });
    expect(invalidate).not.toHaveBeenCalledWith({
      queryKey: QUERY_KEYS.statements.all,
    });
  });

  it("creates the account without a sync stamp until data arrives", async () => {
    const { result } = renderIntake();

    await act(async () => {
      await result.current.submitStrikeKey({
        apiKey: KEY,
        account: null,
        label: "Strike live",
        optIn: false,
      });
    });

    expect((await listSources())[0]?.lastSyncedAt).toBeNull();
  });

  it("adds a key to an existing account without adding a source", async () => {
    const { queryClient, result } = renderIntake();
    const invalidate = vi.spyOn(queryClient, "invalidateQueries");
    let accountId = "";

    await act(async () => {
      const created = await result.current.submitStrikeCsv({
        account: null,
        files: [statementFile("a.csv", STRIKE_CSV_STATEMENT)],
        label: "Strike",
      });

      expect(created.ok).toBe(true);
      accountId = created.ok ? created.source.id : "";
    });

    await act(async () => {
      const keyed = await result.current.submitStrikeKey({
        apiKey: KEY,
        account:
          (await listSources()).find((source) => source.id === accountId) ??
          null,
        label: "",
        optIn: true,
      });

      expect(keyed.ok).toBe(true);
    });

    expect(await listSources()).toHaveLength(1);
    expect(await readStrikeKey(accountId)).toBe(KEY);
    expectInvalidated(invalidate, QUERY_KEYS.strikeKeys.all);
  });

  it("stores the key only when the user opts in", async () => {
    const { result } = renderIntake();

    await act(async () => {
      const submission = await result.current.submitStrikeKey({
        apiKey: KEY,
        account: null,
        label: "Strike live",
        optIn: true,
      });

      expect(submission.ok).toBe(true);
      expect(submission.ok && (await readStrikeKey(submission.source.id))).toBe(
        KEY,
      );
    });
  });

  it("invalidates the strike-key id set when an opt-in stores the key", async () => {
    const { queryClient, result } = renderIntake();
    const invalidate = vi.spyOn(queryClient, "invalidateQueries");

    await act(async () => {
      const submission = await result.current.submitStrikeKey({
        apiKey: KEY,
        account: null,
        label: "Strike live",
        optIn: true,
      });

      expect(submission.ok).toBe(true);
    });

    expectInvalidated(invalidate, QUERY_KEYS.strikeKeys.all);
  });

  it("stores nothing when the user does not opt in", async () => {
    const { queryClient, result } = renderIntake();
    const invalidate = vi.spyOn(queryClient, "invalidateQueries");

    await act(async () => {
      const submission = await result.current.submitStrikeKey({
        apiKey: KEY,
        account: null,
        label: "Strike live",
        optIn: false,
      });

      expect(submission.ok).toBe(true);
      expect(
        submission.ok && (await readStrikeKey(submission.source.id)),
      ).toBeNull();
    });

    expectNotInvalidated(invalidate, QUERY_KEYS.strikeKeys.all);
  });

  it("C19 — remembers the key for the session even when the user does not opt in", async () => {
    const { result } = renderIntake();
    let sourceId: string | null = null;

    await act(async () => {
      const submission = await result.current.submitStrikeKey({
        apiKey: KEY,
        account: null,
        label: "Strike live",
        optIn: false,
      });

      sourceId = submission.ok ? submission.source.id : null;
    });

    expect(sourceId).not.toBeNull();
    expect(readSessionStrikeKey(sourceId ?? "")).toBe(KEY);
    expect(await readStrikeKey(sourceId ?? "")).toBeNull();

    forgetSessionStrikeKey(sourceId ?? "");
  });

  it("keeps the stored key out of the query and mutation cache", async () => {
    const { queryClient, result } = renderIntake();

    await act(async () => {
      await result.current.submitStrikeKey({
        apiKey: KEY,
        account: null,
        label: "Strike live",
        optIn: true,
      });
    });

    const caches = JSON.stringify({
      queries: queryClient.getQueryCache().getAll(),
      mutations: queryClient.getMutationCache().getAll(),
    });

    expect(caches).not.toContain(KEY);
  });

  it("issues no network request when the key is stored or read", async () => {
    const fetchSpy = vi.spyOn(globalThis, "fetch");
    const { result } = renderIntake();

    await act(async () => {
      const submission = await result.current.submitStrikeKey({
        apiKey: KEY,
        account: null,
        label: "Strike live",
        optIn: true,
      });

      if (submission.ok) {
        await readStrikeKey(submission.source.id);
      }
    });

    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("does not add a source when strike rejects the key", async () => {
    const { result } = renderIntake();

    await act(async () => {
      const submission = await result.current.submitStrikeKey({
        apiKey: "nope",
        account: null,
        label: "Bad key",
        optIn: false,
      });

      expect(submission).toMatchObject({ ok: false, reason: "validation" });
    });

    expect(await labels()).not.toContain("Bad key");
  });

  it("imports csv exports into a new account", async () => {
    const { result } = renderIntake();

    await act(async () => {
      const submission = await result.current.submitStrikeCsv({
        account: null,
        files: [statementFile("a.csv", STRIKE_CSV_STATEMENT)],
        label: "Strike export",
      });

      expect(submission.ok && submission.reports).toHaveLength(1);
      expect(submission.ok && submission.reports[0]?.imported).toBe(5);
    });

    const sources = await listSources();

    expect(sources).toHaveLength(1);
    expect(sources[0]?.kind).toBe("strike");
    expect(sources[0]?.lastSyncedAt).not.toBeNull();
  });

  it("invalidates the ledger and sources when a statement import lands", async () => {
    vi.spyOn(Date, "now").mockReturnValue(IMPORT_NOW);
    await upsertSources([
      makeDemoSource({
        id: "src_selected",
        kind: "strike",
        label: "Strike main",
      }),
    ]);
    const account = await findSource("Strike main");
    const { queryClient, result } = renderIntake();
    const invalidate = vi.spyOn(queryClient, "invalidateQueries");

    const submission = await act(async () =>
      result.current.submitStrikeCsv({
        account,
        files: [statementFile("a.csv", STRIKE_CSV_STATEMENT)],
        label: "",
      }),
    );

    expect(submission.ok).toBe(true);
    expect(account.id).toBe("src_selected");
    expectInvalidated(invalidate, QUERY_KEYS.ledger.all);
    expectInvalidated(invalidate, QUERY_KEYS.sources.all);
  });

  it("pairs a Send and a Receive imported into two sources with no wallet source", async () => {
    const header = STRIKE_CSV_STATEMENT.split("\n")[0] ?? "";
    const txid = "f1".repeat(32);
    const strikeTransfer = (
      id: string,
      type: "Send" | "Receive",
      btc: string,
    ) =>
      [
        header,
        `${id},Jun 02 2026 12:00:00,Completed,${type},,,${btc},,,,${txid}`,
      ].join("\n");

    vi.spyOn(Date, "now").mockReturnValue(IMPORT_NOW);
    const { queryClient, result } = renderIntake();
    const sendSubmission = await act(async () =>
      result.current.submitStrikeCsv({
        account: null,
        files: [
          statementFile(
            "send.csv",
            strikeTransfer("w-send", "Send", "-0.00200000"),
          ),
        ],
        label: "Send exchange",
      }),
    );

    expect(sendSubmission.ok).toBe(true);

    const invalidate = vi.spyOn(queryClient, "invalidateQueries");
    const receiveSubmission = await act(async () =>
      result.current.submitStrikeCsv({
        account: null,
        files: [
          statementFile(
            "receive.csv",
            strikeTransfer("w-receive", "Receive", "0.00150000"),
          ),
        ],
        label: "Receive exchange",
      }),
    );

    expect(receiveSubmission.ok).toBe(true);
    expectInvalidated(invalidate, QUERY_KEYS.ledger.all);
    expectInvalidated(invalidate, QUERY_KEYS.sources.all);
    expect(
      (await listSources()).filter((source) => source.kind === "wallet"),
    ).toEqual([]);

    const stored = (await listEvents()).filter((event) => event.txid === txid);
    const outflow = stored.find((event) => event.type === "selfTransferOut");
    const inflow = stored.find((event) => event.type === "selfTransferIn");

    if (
      outflow?.type !== "selfTransferOut" ||
      inflow?.type !== "selfTransferIn"
    ) {
      throw new Error("the two imports should store one Send and one Receive");
    }

    expect(stored).toHaveLength(2);
    expect(outflow).toMatchObject({
      pairingStatus: "paired",
      pairedEventId: inflow.id,
      updatedAt: IMPORT_NOW,
    });
    expect(inflow).toMatchObject({
      pairingStatus: "paired",
      pairedEventId: outflow.id,
      updatedAt: IMPORT_NOW,
    });
  });

  it("lands a second statement in the same account and attributes every event to it", async () => {
    const { result } = renderIntake();
    let sourceId = "";

    await act(async () => {
      const first = await result.current.submitStrikeCsv({
        account: null,
        files: [statementFile("a.csv", STRIKE_CSV_STATEMENT)],
        label: "Strike",
      });

      expect(first.ok).toBe(true);
      sourceId = first.ok ? first.source.id : "";
    });

    const afterFirst = await listSources();
    const firstSyncedAt = afterFirst[0]?.lastSyncedAt ?? 0;

    vi.spyOn(Date, "now").mockReturnValue(firstSyncedAt + 60_000);

    await act(async () => {
      const second = await result.current.submitStrikeCsv({
        account: (await listSources())[0] ?? null,
        files: [statementFile("b.csv", STRIKE_CSV_INFLOWS)],
        label: "",
      });

      expect(second.ok).toBe(true);
    });

    const sources = await listSources();
    const events = await ledgerRepository.listEvents();

    expect(sources).toHaveLength(1);
    expect(sources[0]?.id).toBe(sourceId);
    expect(sources[0]?.lastSyncedAt).toBeGreaterThan(firstSyncedAt);
    expect(events).toHaveLength(7);
    expect(events.every((event) => event.sourceId === sourceId)).toBe(true);
  });

  it("advances the stamp when every row of a statement is a duplicate", async () => {
    const { result } = renderIntake();
    let account: Awaited<ReturnType<typeof listSources>>[number] | null = null;

    await act(async () => {
      const first = await result.current.submitStrikeCsv({
        account: null,
        files: [statementFile("a.csv", STRIKE_CSV_STATEMENT)],
        label: "Strike",
      });

      account = first.ok ? first.source : null;
    });

    const firstSyncedAt = (await listSources())[0]?.lastSyncedAt ?? 0;

    vi.spyOn(Date, "now").mockReturnValue(firstSyncedAt + 60_000);

    await act(async () => {
      const second = await result.current.submitStrikeCsv({
        account,
        files: [statementFile("a-again.csv", STRIKE_CSV_STATEMENT)],
        label: "",
      });

      expect(second.ok && second.reports[0]?.imported).toBe(0);
      expect(second.ok && second.reports[0]?.duplicated).toBeGreaterThan(0);
    });

    expect((await listSources())[0]?.lastSyncedAt).toBe(firstSyncedAt + 60_000);
  });

  it("counts a statement already held by another account duplicated and keeps it in the first", async () => {
    const { result } = renderIntake();
    let firstSourceId = "";

    await act(async () => {
      const first = await result.current.submitStrikeCsv({
        account: null,
        files: [statementFile("a.csv", STRIKE_CSV_STATEMENT)],
        label: "Strike one",
      });

      firstSourceId = first.ok ? first.source.id : "";
    });

    let secondSourceId = "";

    await act(async () => {
      const created = await result.current.submitStrikeKey({
        apiKey: KEY,
        account: null,
        label: "Strike two",
        optIn: false,
      });

      secondSourceId = created.ok ? created.source.id : "";
    });

    await act(async () => {
      const second = await result.current.submitStrikeCsv({
        account:
          (await listSources()).find(
            (source) => source.id === secondSourceId,
          ) ?? null,
        files: [statementFile("a.csv", STRIKE_CSV_STATEMENT)],
        label: "",
      });

      expect(second.ok && second.reports[0]?.imported).toBe(0);
      expect(second.ok && second.reports[0]?.duplicated).toBeGreaterThan(0);
    });

    const events = await ledgerRepository.listEvents();

    expect(events.every((event) => event.sourceId === firstSourceId)).toBe(
      true,
    );
    expect(events.some((event) => event.sourceId === secondSourceId)).toBe(
      false,
    );
  });

  it("re-decides a scanned receipt when the imported statement brings its withdrawal", async () => {
    vi.spyOn(Date, "now").mockReturnValue(IMPORT_NOW);
    await seedWalletSources();
    const importAccount = makeDemoSource({
      id: STRIKE_ACCOUNT.id,
      kind: "strike",
      label: STRIKE_ACCOUNT.label,
    });
    await upsertSources([importAccount]);
    await seedWallet(COLD.id, [
      makeUtxo(COLD.id, SEND_TXID, 0, {
        blockTime: SEND_BLOCK_TIME,
        valueSats: SEND_VALUE_SATS,
      }),
    ]);
    await recordWalletReceipts({
      sourceId: COLD.id,
      sourceLabel: COLD.label,
      settlementCurrency: "USD",
      now: SEND_BLOCK_TIME,
      walletSources: [],
    });

    const fetchSpy = vi.spyOn(globalThis, "fetch");
    const { queryClient, result } = renderIntake();
    let seenAtInvalidation: Awaited<
      ReturnType<typeof ledgerRepository.listEvents>
    > = [];
    const invalidate = vi
      .spyOn(queryClient, "invalidateQueries")
      .mockImplementation(async () => {
        seenAtInvalidation = await ledgerRepository.listEvents();
      });

    await act(async () => {
      const submission = await result.current.submitStrikeCsv({
        account: importAccount,
        files: [statementFile("a.csv", STRIKE_CSV_STATEMENT)],
        label: "",
      });

      expect(submission.ok).toBe(true);
      expect(submission.ok && submission.receiptFailures).toEqual([]);
    });

    const events = await ledgerRepository.listEvents();
    const receiptId = makeLedgerEventId("wallet", `${SEND_TXID}:0`);
    const outflow = events.find((event) => event.type === "selfTransferOut");
    const receipt = events.find((event) => event.id === receiptId);

    expect(outflow).toMatchObject({
      pairingStatus: "paired",
      pairedEventId: receiptId,
      updatedAt: IMPORT_NOW,
    });
    expect(receipt).toMatchObject({
      type: "selfTransferIn",
      occurredAt: SEND_BLOCK_TIME,
      updatedAt: IMPORT_NOW,
      settlementCurrency: "USD",
      sourceId: COLD.id,
      sourceLabel: COLD.label,
      pairingStatus: "paired",
      pairedEventId: outflow?.id,
    });
    expect(fetchSpy).not.toHaveBeenCalled();
    expect(invalidate).toHaveBeenCalledWith({
      queryKey: QUERY_KEYS.ledger.all,
    });
    expect(invalidate).toHaveBeenCalledWith({
      queryKey: QUERY_KEYS.sources.all,
    });
    expect(seenAtInvalidation).toContainEqual(
      expect.objectContaining({ id: receiptId, type: "selfTransferIn" }),
    );
  });

  it("reopens a sealed outflow to a scanned receipt when the imported statement brings its withdrawal", async () => {
    vi.spyOn(Date, "now").mockReturnValue(IMPORT_NOW);
    await seedWalletSources();
    const importAccount = makeDemoSource({
      id: STRIKE_ACCOUNT.id,
      kind: "strike",
      label: STRIKE_ACCOUNT.label,
    });
    await upsertSources([importAccount]);
    await seedWallet(COLD.id, [
      makeUtxo(COLD.id, SEND_TXID, 0, {
        blockTime: SEND_BLOCK_TIME,
        valueSats: SEND_VALUE_SATS,
      }),
    ]);
    await recordWalletReceipts({
      sourceId: COLD.id,
      sourceLabel: COLD.label,
      settlementCurrency: "USD",
      now: SEND_BLOCK_TIME,
      walletSources: [],
    });
    const sealedId = makeLedgerEventId(
      LEDGER_EVENT_ID_NAMESPACE.strikeCsv,
      "44444444-4444-4444-8444-444444444444",
    );
    await ledgerRepository.upsertEvents([
      {
        id: sealedId,
        type: "selfTransferOut",
        occurredAt: SEND_BLOCK_TIME,
        updatedAt: SEND_BLOCK_TIME,
        settlementCurrency: "EUR",
        sats: SEND_VALUE_SATS,
        feeSats: null,
        description: null,
        note: null,
        sourceId: STRIKE_ACCOUNT.id,
        sourceLabel: STRIKE_ACCOUNT.label,
        counterparty: null,
        externalId: "44444444-4444-4444-8444-444444444444",
        txid: SEND_TXID,
        pairingStatus: "unpaired",
        pairedEventId: null,
      },
    ]);

    const { result } = renderIntake();

    await act(async () => {
      const submission = await result.current.submitStrikeCsv({
        account: importAccount,
        files: [statementFile("a.csv", STRIKE_CSV_STATEMENT)],
        label: "",
      });

      expect(submission.ok).toBe(true);
      expect(submission.ok && submission.receiptFailures).toEqual([]);
    });

    const events = await ledgerRepository.listEvents();
    const receiptId = makeLedgerEventId("wallet", `${SEND_TXID}:0`);
    const outflow = events.find((event) => event.id === sealedId);
    const receipt = events.find((event) => event.id === receiptId);

    expect(
      events.filter((event) => event.type === "selfTransferOut"),
    ).toHaveLength(1);
    expect(outflow).toMatchObject({
      pairingStatus: "paired",
      pairedEventId: receiptId,
      updatedAt: IMPORT_NOW,
    });
    expect(receipt).toMatchObject({
      type: "selfTransferIn",
      occurredAt: SEND_BLOCK_TIME,
      updatedAt: IMPORT_NOW,
      pairingStatus: "paired",
      pairedEventId: sealedId,
    });
  });

  it("runs every wallet's receipt pass once with the import's now", async () => {
    vi.spyOn(Date, "now").mockReturnValue(IMPORT_NOW);
    await seedWalletSources();
    await seedWallet(COLD.id, [makeUtxo(COLD.id, CONFIRMED_TXID, 0)]);
    await seedWallet(PASSPORT.id, [
      makeUtxo(PASSPORT.id, SECOND_WALLET_TXID, 0),
    ]);

    const { result } = renderIntake();

    await act(async () => {
      const submission = await submitStatement(result);

      expect(submission.ok).toBe(true);
    });

    const receipts = (await ledgerRepository.listEvents()).filter(
      (event) => event.type === "unknownBasisAcquisition",
    );

    expect(receipts).toHaveLength(2);
    expect(receipts.map((event) => event.sourceId).sort()).toEqual(
      [COLD.id, PASSPORT.id].sort(),
    );
    expect(receipts.every((event) => event.updatedAt === IMPORT_NOW)).toBe(
      true,
    );
  });

  it("keeps the import and names the wallet whose receipts failed", async () => {
    vi.spyOn(Date, "now").mockReturnValue(IMPORT_NOW);
    await seedWalletSources();
    await seedWallet(COLD.id, [makeUtxo(COLD.id, SEND_TXID, 0)]);
    await seedWallet(PASSPORT.id, [
      makeUtxo(PASSPORT.id, SECOND_WALLET_TXID, 0),
    ]);
    vi.spyOn(db.events, "put").mockRejectedValueOnce(
      new Error("quota exceeded"),
    );

    const { queryClient, result } = renderIntake();
    const invalidate = vi.spyOn(queryClient, "invalidateQueries");

    await act(async () => {
      const submission = await submitStatement(result);

      expect(submission.ok).toBe(true);
      expect(submission.ok && submission.reports[0]?.imported).toBe(5);
      expect(submission.ok && submission.receiptFailures).toEqual([
        { sourceId: COLD.id, label: COLD.label },
      ]);
    });

    const events = await ledgerRepository.listEvents();

    expect(events.filter((event) => event.sourceId === COLD.id)).toEqual([]);
    expect(
      events.filter((event) => event.sourceId === PASSPORT.id),
    ).toHaveLength(1);
    expect(hasAskedForPersistence()).toBe(true);
    expect(invalidate).toHaveBeenCalledWith({
      queryKey: QUERY_KEYS.ledger.all,
    });
  });

  it("refuses a label that already exists, trimmed and case-insensitively", async () => {
    const { result } = renderIntake();

    await act(async () => {
      await result.current.submitStrikeKey({
        apiKey: KEY,
        account: null,
        label: "Strike main",
        optIn: false,
      });
    });

    const addressesBefore = await db.addresses.count();

    await act(async () => {
      const submission = await result.current.submitWalletDescriptor({
        descriptor: DEMO_WALLET_DESCRIPTOR,
        label: "  strike MAIN  ",
        accountType: "nativeSegwit",
        confirmedPrefix: false,
        onProgress: () => {},
      });

      expect(submission).toEqual({
        ok: false,
        reason: "duplicateLabel",
        label: "Strike main",
      });
    });

    expect((await listSources()).map((source) => source.label)).toEqual([
      "Strike main",
    ]);
    expect(await db.addresses.count()).toBe(addressesBefore);
  });

  it("refuses a duplicate label for a key intake", async () => {
    const { result } = renderIntake();

    await act(async () => {
      await result.current.submitStrikeKey({
        apiKey: KEY,
        account: null,
        label: "Strike main",
        optIn: false,
      });
    });

    await act(async () => {
      const submission = await result.current.submitStrikeKey({
        apiKey: KEY,
        account: null,
        label: " strike main ",
        optIn: true,
      });

      expect(submission).toEqual({
        ok: false,
        reason: "duplicateLabel",
        label: "Strike main",
      });
    });

    expect(await listSources()).toHaveLength(1);
    expect(await readStrikeKey((await listSources())[0]?.id ?? "")).toBeNull();
  });

  it("refuses a duplicate label while a file cannot be read", async () => {
    const { queryClient, result } = renderIntake();

    await act(async () => {
      await result.current.submitStrikeKey({
        apiKey: KEY,
        account: null,
        label: "Strike main",
        optIn: false,
      });
    });

    const invalidate = vi.spyOn(queryClient, "invalidateQueries");

    await act(async () => {
      const submission = await result.current.submitStrikeCsv({
        account: null,
        files: [unreadableFile()],
        label: "STRIKE MAIN",
      });

      expect(submission).toEqual({
        ok: false,
        reason: "duplicateLabel",
        label: "Strike main",
      });
    });

    expect(await ledgerRepository.listEvents()).toHaveLength(0);
    expectNotInvalidated(invalidate, QUERY_KEYS.ledger.all);
    expectNotInvalidated(invalidate, QUERY_KEYS.sources.all);
  });

  it("refuses a descriptor that is not a zpub", async () => {
    const { result } = renderIntake();

    await act(async () => {
      const submission = await result.current.submitWalletDescriptor({
        descriptor: DEMO_XPUB_DESCRIPTOR,
        label: "Ledger cold",
        accountType: "nativeSegwit",
        confirmedPrefix: false,
        onProgress: () => {},
      });

      expect(submission.ok).toBe(false);
      expect(
        submission.ok === false &&
          submission.reason === "validation" &&
          submission.validation,
      ).toEqual({
        valid: false,
        reason: "unconfirmedPrefix",
        detectedPrefix: "xpub",
      });
    });

    expect(await labels()).not.toContain("Ledger cold");
  });

  it("adds a wallet from a confirmed xpub", async () => {
    const { result } = renderIntake();

    await act(async () => {
      const submission = await result.current.submitWalletDescriptor({
        descriptor: DEMO_XPUB_DESCRIPTOR,
        label: "Ledger",
        accountType: "nativeSegwit",
        confirmedPrefix: true,
        onProgress: () => {},
      });

      expect(submission.ok).toBe(true);
    });

    expect(await labels()).toContain("Ledger");
  });

  it("refuses a descriptor whose account is already stored and starts no scan", async () => {
    await sourceRepository.saveWalletSource({
      source: makeDemoSource({
        id: "src_ledger",
        kind: "wallet",
        label: "Ledger cold",
      }),
      descriptor: DEMO_WALLET_DESCRIPTOR,
    });
    const { result } = renderIntake();

    await act(async () => {
      const submission = await result.current.submitWalletDescriptor({
        descriptor: DEMO_WALLET_DESCRIPTOR,
        label: "Ledger again",
        accountType: "nativeSegwit",
        confirmedPrefix: false,
        onProgress: () => {},
      });

      expect(submission).toEqual({
        ok: false,
        reason: "duplicateDescriptor",
        label: "Ledger cold",
      });
    });

    expect(await labels()).toEqual(["Ledger cold"]);
    expect(await db.addresses.count()).toBe(0);
    expect(await db.utxos.count()).toBe(0);
  });

  it("refuses the other spelling of a stored account, whatever its status", async () => {
    await sourceRepository.saveWalletSource({
      source: makeDemoSource({
        id: "src_ledger",
        kind: "wallet",
        label: "Ledger cold",
        status: "error",
        lastError: "CHAIN_QUERY_FAILED",
      }),
      descriptor: DEMO_WALLET_DESCRIPTOR,
    });
    const { result } = renderIntake();

    await act(async () => {
      const submission = await result.current.submitWalletDescriptor({
        descriptor: DEMO_XPUB_DESCRIPTOR,
        label: "Ledger xpub",
        accountType: "nativeSegwit",
        confirmedPrefix: true,
        onProgress: () => {},
      });

      expect(submission).toEqual({
        ok: false,
        reason: "duplicateDescriptor",
        label: "Ledger cold",
      });
    });

    expect(await db.addresses.count()).toBe(0);
  });

  it("refuses a legacy account rather than deriving from it", async () => {
    const { result } = renderIntake();

    await act(async () => {
      const submission = await result.current.submitWalletDescriptor({
        descriptor: DEMO_XPUB_DESCRIPTOR,
        label: "Old wallet",
        accountType: "legacy",
        confirmedPrefix: true,
        onProgress: () => {},
      });

      expect(
        submission.ok === false &&
          submission.reason === "validation" &&
          submission.validation,
      ).toEqual({
        valid: false,
        reason: "unsupportedAccountType",
        detectedPrefix: "xpub",
      });
    });

    expect(await labels()).not.toContain("Old wallet");
  });

  it("scans a zpub, persists its rows, stamps the completion time and writes its receipt", async () => {
    const { result } = renderIntake();

    await act(async () => {
      const submission = await result.current.submitWalletDescriptor({
        descriptor: DEMO_WALLET_DESCRIPTOR,
        label: "Ledger cold",
        accountType: "nativeSegwit",
        confirmedPrefix: false,
        onProgress: () => {},
      });

      expect(submission.ok).toBe(true);
      expect(submission.ok && submission.scan).toMatchObject({
        status: "complete",
        utxoCount: 4,
        chains: {
          external: {
            scannedAddresses: 20,
            usedAddresses: 2,
            boundaryState: "limitReachedBoundaryUsed",
          },
          internal: {
            scannedAddresses: 20,
            usedAddresses: 0,
            boundaryState: "complete",
          },
        },
      });
      expect(submission.ok && submission.source.lastSyncedAt).not.toBeNull();
    });

    expect(await labels()).toContain("Ledger cold");

    const source = await findSource("Ledger cold");

    expect(source).toMatchObject({
      kind: "wallet",
      status: "active",
      lastError: null,
    });
    expect(source.lastSyncedAt).toBeGreaterThanOrEqual(source.createdAt);
    expect(await listAddresses(source.id)).toHaveLength(40);
    expect(await listUtxos(source.id)).toHaveLength(4);
    expect((await db.sources.get(source.id))?.descriptor).toBe(
      DEMO_WALLET_DESCRIPTOR,
    );

    const events = await ledgerRepository.listEvents();
    const receiptId = makeLedgerEventId("wallet", `${CONFIRMED_TXID}:0`);
    const receipt = events.find((event) => event.id === receiptId);

    expect(events).toHaveLength(5);
    expect(
      events.filter((event) => event.type === "unknownBasisAcquisition"),
    ).toHaveLength(3);
    expect(
      events.filter((event) => event.type === "selfTransferOut"),
    ).toHaveLength(2);
    expect(receipt).toEqual({
      id: receiptId,
      type: "unknownBasisAcquisition",
      occurredAt: CONFIRMED_BLOCK_TIME,
      updatedAt: source.lastSyncedAt,
      settlementCurrency: "USD",
      sats: CONFIRMED_VALUE_SATS,
      feeSats: null,
      description: null,
      note: null,
      sourceId: source.id,
      sourceLabel: "Ledger cold",
      counterparty: null,
      externalId: `${CONFIRMED_TXID}:0`,
      txid: CONFIRMED_TXID,
      amountMinor: null,
      basisProvenance: "unknown",
      classification: null,
    });
    expect(await listUtxos(source.id)).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          txid: CONFIRMED_TXID,
          vout: 0,
          linkedEventId: receiptId,
        }),
      ]),
    );
  });

  it("stamps the completion time for a completed scan that found nothing", async () => {
    server.use(
      http.get("*/api/v1/chain/history", () =>
        HttpResponse.json({
          success: true,
          data: {
            data: [],
            pagination: {
              nextCursor: null,
              prevCursor: null,
              hasNextPage: false,
            },
          },
        }),
      ),
    );
    const { result } = renderIntake();

    await act(async () => {
      const submission = await result.current.submitWalletDescriptor({
        descriptor: DEMO_WALLET_DESCRIPTOR,
        label: "Empty wallet",
        accountType: "nativeSegwit",
        confirmedPrefix: false,
        onProgress: () => {},
      });

      expect(submission.ok && submission.scan).toMatchObject({
        status: "complete",
        utxoCount: 0,
        chains: {
          external: { usedAddresses: 0, boundaryState: "complete" },
          internal: { usedAddresses: 0, boundaryState: "complete" },
        },
      });
    });

    const source = await findSource("Empty wallet");

    expect(source).toMatchObject({
      status: "active",
      lastError: null,
    });
    expect(source.lastSyncedAt).not.toBeNull();
    expect(source.lastSyncedAt).toBeGreaterThanOrEqual(source.createdAt);
    expect(await listAddresses(source.id)).toHaveLength(40);
    expect(await listUtxos(source.id)).toEqual([]);
    expect(await ledgerRepository.listEvents()).toEqual([]);
  });

  it("records a failure code and leaves no rows behind", async () => {
    server.use(
      http.get("*/api/v1/chain/history", () =>
        HttpResponse.json(
          {
            success: false,
            error: {
              code: "CHAIN_RATE_LIMITED",
              message: "Too many requests from this client",
            },
          },
          { status: 429 },
        ),
      ),
    );
    const { queryClient, result } = renderIntake();
    const invalidate = vi.spyOn(queryClient, "invalidateQueries");

    await act(async () => {
      const submission = await result.current.submitWalletDescriptor({
        descriptor: DEMO_WALLET_DESCRIPTOR,
        label: "Ledger cold",
        accountType: "nativeSegwit",
        confirmedPrefix: false,
        onProgress: () => {},
      });

      expect(submission).toMatchObject({
        ok: false,
        reason: "scanFailed",
        code: "CHAIN_RATE_LIMITED",
        scan: { status: "error", utxoCount: 0 },
      });
    });

    const source = await findSource("Ledger cold");

    expect(source).toMatchObject({
      status: "error",
      lastError: "CHAIN_RATE_LIMITED",
      lastSyncedAt: null,
    });
    expect(source.lastError).not.toContain("Too many");
    expect((await db.sources.get(source.id))?.descriptor).toBe(
      DEMO_WALLET_DESCRIPTOR,
    );
    expect(await listAddresses(source.id)).toEqual([]);
    expect(await listUtxos(source.id)).toEqual([]);
    expect(await ledgerRepository.listEvents()).toEqual([]);
    expect(invalidate).not.toHaveBeenCalledWith({
      queryKey: QUERY_KEYS.ledger.all,
    });
  });

  it("C13 — keeps the wallet a partial walk observed and reports it added", async () => {
    vi.spyOn(chainStateRepository, "recordUtxos").mockRejectedValueOnce(
      new Error("quota exceeded"),
    );
    const { result } = renderIntake();

    await act(async () => {
      const submission = await result.current.submitWalletDescriptor({
        descriptor: DEMO_WALLET_DESCRIPTOR,
        label: "Ledger cold",
        accountType: "nativeSegwit",
        confirmedPrefix: false,
        onProgress: () => {},
      });

      expect(submission.ok).toBe(true);
      expect(submission.ok && submission.scan.chains.external).toMatchObject({
        scannedAddresses: 20,
        usedAddresses: 2,
      });
    });

    const source = await findSource("Ledger cold");

    expect(source).toMatchObject({
      status: "active",
      lastError: "CHAIN_STATE_WRITE_FAILED",
    });
    expect(source.lastSyncedAt).not.toBeNull();
    expect(await listAddresses(source.id)).toHaveLength(40);
  });

  it("discards the wallet when the outcome cannot be stamped", async () => {
    vi.spyOn(db.sources, "update").mockRejectedValueOnce(
      new Error("quota exceeded"),
    );
    const { result } = renderIntake();

    await act(async () => {
      const submission = await result.current.submitWalletDescriptor({
        descriptor: DEMO_WALLET_DESCRIPTOR,
        label: "Ledger cold",
        accountType: "nativeSegwit",
        confirmedPrefix: false,
        onProgress: () => {},
      });

      expect(submission).toEqual({ ok: false, reason: "storage" });
    });

    expect(await labels()).not.toContain("Ledger cold");
    expect(await db.addresses.count()).toBe(0);
    expect(await db.utxos.count()).toBe(0);

    await act(async () => {
      const retry = await result.current.submitWalletDescriptor({
        descriptor: DEMO_WALLET_DESCRIPTOR,
        label: "Ledger cold",
        accountType: "nativeSegwit",
        confirmedPrefix: false,
        onProgress: () => {},
      });

      expect(retry.ok).toBe(true);
    });

    expect(await labels()).toContain("Ledger cold");
  });

  it("never puts the wallet descriptor into the query or mutation cache", async () => {
    const { queryClient, result } = renderIntake();

    await act(async () => {
      const submission = await result.current.submitWalletDescriptor({
        descriptor: DEMO_WALLET_DESCRIPTOR,
        label: "Ledger cold",
        accountType: "nativeSegwit",
        confirmedPrefix: false,
        onProgress: () => {},
      });

      expect(submission.ok).toBe(true);
    });

    const caches = JSON.stringify({
      queries: queryClient.getQueryCache().getAll(),
      mutations: queryClient.getMutationCache().getAll(),
    });

    expect(caches).not.toContain(DEMO_WALLET_DESCRIPTOR);
  });

  it("invalidates the ledger once the receipts land", async () => {
    const { queryClient, result } = renderIntake();
    const invalidate = vi.spyOn(queryClient, "invalidateQueries");

    await act(async () => {
      const submission = await result.current.submitWalletDescriptor({
        descriptor: DEMO_WALLET_DESCRIPTOR,
        label: "Ledger cold",
        accountType: "nativeSegwit",
        confirmedPrefix: false,
        onProgress: () => {},
      });

      expect(submission.ok).toBe(true);
    });

    expect(invalidate).toHaveBeenCalledWith({
      queryKey: QUERY_KEYS.ledger.all,
    });
    expect(invalidate).toHaveBeenCalledWith({
      queryKey: QUERY_KEYS.sources.all,
    });
    expect(await ledgerRepository.listEvents()).toHaveLength(5);
  });

  it("surfaces a failed receipt write without discarding the recorded wallet", async () => {
    vi.spyOn(db.events, "put").mockRejectedValueOnce(
      new Error("quota exceeded"),
    );
    const { queryClient, result } = renderIntake();
    const invalidate = vi.spyOn(queryClient, "invalidateQueries");

    expect(hasAskedForPersistence()).toBe(false);

    await act(async () => {
      const submission = await result.current.submitWalletDescriptor({
        descriptor: DEMO_WALLET_DESCRIPTOR,
        label: "Ledger cold",
        accountType: "nativeSegwit",
        confirmedPrefix: false,
        onProgress: () => {},
      });

      expect(submission).toMatchObject({
        ok: false,
        reason: "ledger",
        source: { status: "active", lastSyncedAt: expect.any(Number) },
      });
    });

    const source = await findSource("Ledger cold");

    expect(await labels()).toContain("Ledger cold");
    expect((await db.sources.get(source.id))?.descriptor).toBe(
      DEMO_WALLET_DESCRIPTOR,
    );
    expect(await listAddresses(source.id)).toHaveLength(40);
    expect(await listUtxos(source.id)).toHaveLength(4);
    expect(await ledgerRepository.listEvents()).toEqual([]);
    expect(hasAskedForPersistence()).toBe(true);
    expect(invalidate).toHaveBeenCalledWith({
      queryKey: QUERY_KEYS.sources.all,
    });
    expect(invalidate).not.toHaveBeenCalledWith({
      queryKey: QUERY_KEYS.ledger.all,
    });

    await act(async () => {
      const retry = await result.current.submitWalletDescriptor({
        descriptor: DEMO_WALLET_DESCRIPTOR,
        label: "Ledger cold",
        accountType: "nativeSegwit",
        confirmedPrefix: false,
        onProgress: () => {},
      });

      expect(retry).toEqual({
        ok: false,
        reason: "duplicateLabel",
        label: "Ledger cold",
      });
    });
  });
});

const COINBASE_SEND_BLOCK_TIME = Date.UTC(2024, 1, 5, 12, 0, 0);
const COINBASE_SEND_VALUE_SATS = 50_000;

const coinbaseFile = (name = "coinbase-transactions.csv"): File =>
  statementFile(name, COINBASE_CSV_EXPORT);

const submitCoinbaseStatement = async (
  result: { current: ReturnType<typeof useSourceIntake> },
  input: {
    account?: Source | null;
    label?: string;
    files?: readonly File[];
  } = {},
) =>
  await result.current.submitCoinbaseCsv({
    account: input.account ?? null,
    files: input.files ?? [coinbaseFile()],
    label: input.label ?? "Coinbase",
  });

describe("useSourceIntake coinbase statements", () => {
  it("creates a coinbase account, imports into it and stamps the delivery", async () => {
    vi.spyOn(Date, "now").mockReturnValue(IMPORT_NOW);
    const { queryClient, result } = renderIntake();
    const invalidate = vi.spyOn(queryClient, "invalidateQueries");

    await act(async () => {
      const submission = await submitCoinbaseStatement(result, {
        label: "  Coinbase main  ",
      });

      expect(submission.ok && submission.reports[0]?.imported).toBe(5);
      expect(submission.ok && submission.receiptFailures).toEqual([]);
    });

    const sources = await listSources();

    expect(sources).toHaveLength(1);
    expect(sources[0]).toMatchObject({
      kind: "coinbase",
      label: "Coinbase main",
      status: "active",
      lastError: null,
      lastSyncedAt: IMPORT_NOW,
    });
    expect(await ledgerRepository.listEvents()).toHaveLength(5);
    expect(invalidate).toHaveBeenCalledWith({
      queryKey: QUERY_KEYS.ledger.all,
    });
    expect(invalidate).toHaveBeenCalledWith({
      queryKey: QUERY_KEYS.sources.all,
    });
  });

  it("advances the stamp when every row of a second export is a duplicate", async () => {
    vi.spyOn(Date, "now").mockReturnValue(IMPORT_NOW);
    const { result } = renderIntake();
    let account: Source | null = null;

    await act(async () => {
      const first = await submitCoinbaseStatement(result);
      account = first.ok ? first.source : null;

      expect(first.ok).toBe(true);
    });

    vi.spyOn(Date, "now").mockReturnValue(IMPORT_NOW + 60_000);

    await act(async () => {
      const second = await submitCoinbaseStatement(result, {
        account,
        label: "",
      });

      expect(second.ok && second.reports[0]?.imported).toBe(0);
      expect(second.ok && second.reports[0]?.duplicated).toBe(5);
    });

    expect((await listSources())[0]?.lastSyncedAt).toBe(IMPORT_NOW + 60_000);
    expect(await ledgerRepository.listEvents()).toHaveLength(5);
  });

  it("refuses a duplicate label and writes nothing", async () => {
    const { result } = renderIntake();

    await act(async () => {
      await submitCoinbaseStatement(result, { label: "Coinbase main" });
    });
    const eventsBefore = await ledgerRepository.listEvents();

    await act(async () => {
      const submission = await submitCoinbaseStatement(result, {
        label: "  COINBASE MAIN ",
      });

      expect(submission).toEqual({
        ok: false,
        reason: "duplicateLabel",
        label: "Coinbase main",
      });
    });

    expect(await listSources()).toHaveLength(1);
    expect(await ledgerRepository.listEvents()).toEqual(eventsBefore);
  });

  it("pairs a Coinbase Send with a stored wallet output in the same import", async () => {
    vi.spyOn(Date, "now").mockReturnValue(IMPORT_NOW);
    await seedWalletSources();
    await seedWallet(COLD.id, [
      makeUtxo(COLD.id, SEND_TXID, 0, {
        blockTime: COINBASE_SEND_BLOCK_TIME,
        valueSats: COINBASE_SEND_VALUE_SATS,
      }),
    ]);

    const { result } = renderIntake();

    await act(async () => {
      const submission = await submitCoinbaseStatement(result, {
        account: makeDemoSource({
          id: COINBASE_ACCOUNT.id,
          kind: "coinbase",
          label: COINBASE_ACCOUNT.label,
        }),
        label: "",
      });

      expect(submission.ok && submission.receiptFailures).toEqual([]);
    });

    const events = await ledgerRepository.listEvents();
    const receiptId = makeLedgerEventId("wallet", `${SEND_TXID}:0`);
    const outflow = events.find((event) => event.type === "selfTransferOut");
    const receipt = events.find((event) => event.id === receiptId);

    expect(outflow).toMatchObject({
      pairingStatus: "paired",
      pairedEventId: receiptId,
      updatedAt: IMPORT_NOW,
    });
    expect(receipt).toMatchObject({
      type: "selfTransferIn",
      occurredAt: COINBASE_SEND_BLOCK_TIME,
      updatedAt: IMPORT_NOW,
      sourceId: COLD.id,
      sourceLabel: COLD.label,
      pairingStatus: "paired",
      pairedEventId: outflow?.id,
    });
  });

  it("keeps the import and names the wallet whose receipts failed", async () => {
    vi.spyOn(Date, "now").mockReturnValue(IMPORT_NOW);
    await seedWalletSources();
    await seedWallet(COLD.id, [
      makeUtxo(COLD.id, SEND_TXID, 0, {
        blockTime: COINBASE_SEND_BLOCK_TIME,
        valueSats: COINBASE_SEND_VALUE_SATS,
      }),
    ]);
    vi.spyOn(db.events, "put").mockRejectedValueOnce(
      new Error("quota exceeded"),
    );

    const { result } = renderIntake();

    await act(async () => {
      const submission = await submitCoinbaseStatement(result);

      expect(submission.ok).toBe(true);
      expect(submission.ok && submission.reports[0]?.imported).toBe(5);
      expect(submission.ok && submission.receiptFailures).toEqual([
        { sourceId: COLD.id, label: COLD.label },
      ]);
    });

    expect(
      (await ledgerRepository.listEvents()).filter(
        (event) => event.sourceId === COLD.id,
      ),
    ).toEqual([]);
  });
});
