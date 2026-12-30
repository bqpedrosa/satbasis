import {
  DEMO_SECOND_ACCOUNT_DESCRIPTOR,
  DEMO_WALLET_DESCRIPTOR,
  DEMO_XPUB_DESCRIPTOR,
  makeDemoLedgerEvents,
} from "@satbasis/core/fixtures";
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  forgetAllSessionStrikeKeys,
  readSessionStrikeKey,
  rememberStrikeKey,
} from "@/lib";
import {
  chainStateRepository,
  deleteStoredLedgerEvent,
  forgetStrikeKey,
  ledgerRepository,
  listDeletedEvents,
  listGroups,
  listSources,
  listStatements,
  readReconciliation,
  readStrikeKey,
  recordDelivery,
  saveReconciliation,
  saveStatements,
  saveStrikeKey,
  sourceRepository,
  statementRepository,
} from "@/lib/db";
import { db } from "@/lib/db/client";
import { resetSourceStore } from "@/mocks/source-store";
import { makeTransferGroup } from "../test/backup-fixtures";
import { makeReconciliationRecord } from "../test/reconciliation-fixtures";
import { makeAddress, makeUtxo } from "../test/wallet-fixtures";
import {
  addSource,
  beginWalletSource,
  clearSources,
  DuplicateSourceDescriptorError,
  DuplicateSourceLabelError,
  listSources as listStoreSources,
  removeSource,
  SourceRemovalError,
} from "./sources-store";

beforeEach(async () => {
  forgetAllSessionStrikeKeys();
  await resetSourceStore();
  await ledgerRepository.clear();
  await db.addresses.clear();
  await db.utxos.clear();
  await db.reconciliations.clear();
});

describe("sources store", () => {
  it("lists the demo sources", async () => {
    const sources = await listStoreSources();

    expect(sources).toHaveLength(3);
    expect(sources.map((source) => source.id)).toContain("src_cold");
    expect(sources.map((source) => source.id)).not.toContain("src_strike_csv");
  });

  it("hands out a copy rather than its own array", async () => {
    (await listStoreSources()).pop();

    expect(await listStoreSources()).toHaveLength(3);
  });

  it("adds a new source with no sync stamp until data arrives", async () => {
    const source = await addSource({ kind: "strike", label: "Ledger" });

    expect(source.kind).toBe("strike");
    expect(source.label).toBe("Ledger");
    expect(source.status).toBe("active");
    expect(source.lastSyncedAt).toBeNull();
    expect(source.createdAt).toBe(source.updatedAt);
    expect((await listStoreSources())[0]?.id).toBe(source.id);
  });

  it("falls back to a time-based id without a random uuid", async () => {
    vi.spyOn(globalThis.crypto, "randomUUID").mockReturnValueOnce(
      undefined as unknown as ReturnType<typeof globalThis.crypto.randomUUID>,
    );

    const source = await addSource({ kind: "strike", label: "No uuid" });

    expect(source.id).toMatch(/^src_\d+_[a-z0-9]+$/);
  });

  it("stores the label trimmed", async () => {
    const source = await addSource({
      kind: "strike",
      label: "  Strike main  ",
    });

    expect(source.label).toBe("Strike main");
  });

  it("persists a wallet as syncing before its scan starts", async () => {
    const source = await beginWalletSource({
      label: "Ledger",
      descriptor: "zpub-descriptor",
      scriptType: "p2wpkh",
    });

    expect(source.status).toBe("syncing");
    expect(source.lastSyncedAt).toBeNull();
    expect(
      (await listSources()).find((row) => row.id === source.id),
    ).toMatchObject({
      kind: "wallet",
      status: "syncing",
      lastSyncedAt: null,
    });
  });

  it("refuses a label that collides after trimming and case folding", async () => {
    await addSource({ kind: "strike", label: "Strike main" });

    await expect(
      addSource({ kind: "wallet", label: "  strike MAIN " }),
    ).rejects.toThrow(DuplicateSourceLabelError);
    await expect(
      beginWalletSource({
        label: "STRIKE MAIN",
        descriptor: "zpub-descriptor",
        scriptType: "p2wpkh",
      }),
    ).rejects.toThrow(DuplicateSourceLabelError);

    expect(
      (await listStoreSources()).filter(
        (source) => source.label.toLowerCase() === "strike main",
      ),
    ).toHaveLength(1);
  });

  it("counts a legacy-labelled row in the collision check and names it", async () => {
    await db.sources.put({
      id: "src_legacy",
      kind: "strike-api",
      label: "Old strike",
      status: "active",
      lastSyncedAt: null,
      lastError: null,
      createdAt: 1,
      updatedAt: 1,
    });

    await expect(
      addSource({ kind: "strike", label: "old STRIKE" }),
    ).rejects.toMatchObject({ label: "Old strike" });
  });

  it("refuses a stored account's identical descriptor, naming its source", async () => {
    await beginWalletSource({
      label: "Ledger cold",
      descriptor: DEMO_WALLET_DESCRIPTOR,
      scriptType: "p2wpkh",
    });

    const refusal = beginWalletSource({
      label: "Ledger again",
      descriptor: DEMO_WALLET_DESCRIPTOR,
      scriptType: "p2wpkh",
    });

    await expect(refusal).rejects.toThrow(DuplicateSourceDescriptorError);
    await expect(refusal).rejects.toMatchObject({ label: "Ledger cold" });
  });

  it("refuses the other spelling of a stored account's descriptor", async () => {
    await beginWalletSource({
      label: "Ledger cold",
      descriptor: DEMO_WALLET_DESCRIPTOR,
      scriptType: "p2wpkh",
    });

    await expect(
      beginWalletSource({
        label: "Ledger as xpub",
        descriptor: DEMO_XPUB_DESCRIPTOR,
        scriptType: "p2wpkh",
      }),
    ).rejects.toMatchObject({ label: "Ledger cold" });
  });

  it("refuses a padded descriptor against a stored one, on either side", async () => {
    await beginWalletSource({
      label: "Account zero",
      descriptor: `  ${DEMO_WALLET_DESCRIPTOR}\n`,
      scriptType: "p2wpkh",
    });

    await expect(
      beginWalletSource({
        label: "Zero again",
        descriptor: DEMO_WALLET_DESCRIPTOR,
        scriptType: "p2wpkh",
      }),
    ).rejects.toMatchObject({ label: "Account zero" });

    await beginWalletSource({
      label: "Account one",
      descriptor: DEMO_SECOND_ACCOUNT_DESCRIPTOR,
      scriptType: "p2wpkh",
    });

    await expect(
      beginWalletSource({
        label: "One again",
        descriptor: `  ${DEMO_SECOND_ACCOUNT_DESCRIPTOR}\n`,
        scriptType: "p2wpkh",
      }),
    ).rejects.toMatchObject({ label: "Account one" });
  });

  it("admits two accounts of one seed", async () => {
    await beginWalletSource({
      label: "Account zero",
      descriptor: DEMO_WALLET_DESCRIPTOR,
      scriptType: "p2wpkh",
    });

    const second = await beginWalletSource({
      label: "Account one",
      descriptor: DEMO_SECOND_ACCOUNT_DESCRIPTOR,
      scriptType: "p2wpkh",
    });

    expect(second.label).toBe("Account one");
    expect(await db.sources.get(second.id)).toMatchObject({
      kind: "wallet",
      descriptor: DEMO_SECOND_ACCOUNT_DESCRIPTOR,
    });
  });

  it("ignores a stored row that is not a wallet", async () => {
    await db.sources.put({
      id: "src_legacy_wallet_key",
      kind: "strike-csv",
      label: "Old strike",
      status: "active",
      lastSyncedAt: null,
      lastError: null,
      createdAt: 1,
      updatedAt: 1,
      descriptor: DEMO_WALLET_DESCRIPTOR,
    });

    const source = await beginWalletSource({
      label: "Ledger cold",
      descriptor: DEMO_WALLET_DESCRIPTOR,
      scriptType: "p2wpkh",
    });

    expect(source.label).toBe("Ledger cold");
  });

  it("ignores a stored wallet's status and label", async () => {
    await db.sources.put({
      id: "src_failed_wallet",
      kind: "wallet",
      label: "Failed wallet",
      status: "error",
      lastSyncedAt: null,
      lastError: "CHAIN_QUERY_FAILED",
      createdAt: 1,
      updatedAt: 1,
      descriptor: DEMO_WALLET_DESCRIPTOR,
    });

    await expect(
      beginWalletSource({
        label: "Looks new",
        descriptor: DEMO_XPUB_DESCRIPTOR,
        scriptType: "p2wpkh",
      }),
    ).rejects.toMatchObject({ label: "Failed wallet" });
  });

  it("does not refuse over a stored descriptor that does not decode", async () => {
    await beginWalletSource({
      label: "Placeholder one",
      descriptor: "zpub-placeholder",
      scriptType: "p2wpkh",
    });

    const second = await beginWalletSource({
      label: "Placeholder two",
      descriptor: "zpub-placeholder-again",
      scriptType: "p2wpkh",
    });

    expect(second.label).toBe("Placeholder two");
  });

  it("writes no source, address or chain-state row when it refuses", async () => {
    await beginWalletSource({
      label: "Ledger cold",
      descriptor: DEMO_WALLET_DESCRIPTOR,
      scriptType: "p2wpkh",
    });
    const before = await listStoreSources();

    await expect(
      beginWalletSource({
        label: "Ledger again",
        descriptor: DEMO_XPUB_DESCRIPTOR,
        scriptType: "p2wpkh",
      }),
    ).rejects.toThrow(DuplicateSourceDescriptorError);

    expect(await listStoreSources()).toEqual(before);
    expect(await db.addresses.count()).toBe(0);
    expect(await db.utxos.count()).toBe(0);
  });

  it("reports the label collision first when both collide", async () => {
    await beginWalletSource({
      label: "Ledger cold",
      descriptor: DEMO_WALLET_DESCRIPTOR,
      scriptType: "p2wpkh",
    });

    await expect(
      beginWalletSource({
        label: "  ledger COLD ",
        descriptor: DEMO_XPUB_DESCRIPTOR,
        scriptType: "p2wpkh",
      }),
    ).rejects.toThrow(DuplicateSourceLabelError);
  });

  it("removes a source", async () => {
    await removeSource("src_strike");

    expect((await listStoreSources()).map((source) => source.id)).not.toContain(
      "src_strike",
    );
  });

  it("forgets the removed source's key without touching another source's key", async () => {
    await saveStrikeKey("src_strike", "fake-strike-key-for-strike");
    await saveStrikeKey("src_cold", "fake-strike-key-for-cold");

    await removeSource("src_strike");

    expect(await readStrikeKey("src_strike")).toBeNull();
    expect(await readStrikeKey("src_cold")).toBe("fake-strike-key-for-cold");
  });

  it("forgets the removed source's session key and reconciliation record, and keeps another source's", async () => {
    rememberStrikeKey("src_strike", "fake-session-key-for-strike");
    rememberStrikeKey("src_cold", "fake-session-key-for-cold");

    await saveReconciliation(
      makeReconciliationRecord({ sourceId: "src_strike" }),
    );
    await saveReconciliation(
      makeReconciliationRecord({ sourceId: "src_cold" }),
    );

    await removeSource("src_strike");

    expect(readSessionStrikeKey("src_strike")).toBeNull();
    expect(readSessionStrikeKey("src_cold")).toBe("fake-session-key-for-cold");
    expect(await readReconciliation("src_strike")).toBeNull();
    expect(await readReconciliation("src_cold")).not.toBeNull();
  });

  it("drops every session key when the sources are cleared", async () => {
    rememberStrikeKey("src_strike", "fake-session-key-for-strike");

    await clearSources();

    expect(readSessionStrikeKey("src_strike")).toBeNull();
  });

  it("C19 — removes the removed source's statement records before its row goes", async () => {
    const source = await addSource({
      kind: "strike",
      label: "Statement account",
    });
    const record = {
      sourceId: source.id,
      fileName: "strike-2025-09.csv",
      format: "strike" as const,
      importedAt: 1_700_000_300_000,
      period: { from: 1_700_000_000_000, to: 1_700_000_200_000 },
      unrecognisedRows: [],
    };

    await saveStatements([
      record,
      { ...record, sourceId: "src_strike", fileName: "strike-2025-08.csv" },
    ]);

    await removeSource(source.id);

    expect((await listStatements()).map((row) => row.sourceId)).toEqual([
      "src_strike",
    ]);
  });

  it("writes no event when an account with no entries is removed", async () => {
    const source = await addSource({
      kind: "strike",
      label: "Empty account",
    });

    await saveStrikeKey(source.id, "fake-strike-key-for-tests");
    await saveStrikeKey("src_strike", "fake-strike-key-for-strike");
    await ledgerRepository.upsertEvents(makeDemoLedgerEvents());
    const eventsBefore = await ledgerRepository.listEvents();

    await removeSource(source.id);

    expect(await ledgerRepository.listEvents()).toEqual(eventsBefore);
    expect(await readStrikeKey(source.id)).toBeNull();
    expect(await readStrikeKey("src_strike")).toBe(
      "fake-strike-key-for-strike",
    );
    expect((await listStoreSources()).map((row) => row.id)).not.toContain(
      source.id,
    );
  });

  it("deletes the removed wallet's chain state and keeps another wallet's", async () => {
    const removed = await beginWalletSource({
      label: "Ledger gone",
      descriptor: DEMO_WALLET_DESCRIPTOR,
      scriptType: "p2wpkh",
    });
    const kept = await beginWalletSource({
      label: "Ledger kept",
      descriptor: DEMO_SECOND_ACCOUNT_DESCRIPTOR,
      scriptType: "p2wpkh",
    });

    await db.addresses.bulkPut([makeAddress(removed.id), makeAddress(kept.id)]);
    await db.utxos.bulkPut([
      makeUtxo(removed.id, `${`f`.repeat(63)}0`, 0),
      makeUtxo(kept.id, `${`f`.repeat(63)}1`, 1),
    ]);

    await removeSource(removed.id);

    expect(
      await db.addresses.where("walletId").equals(removed.id).count(),
    ).toBe(0);
    expect(await db.utxos.where("walletId").equals(removed.id).count()).toBe(0);
    expect(await db.addresses.where("walletId").equals(kept.id).count()).toBe(
      1,
    );
    expect(await db.utxos.where("walletId").equals(kept.id).count()).toBe(1);
  });

  it("removes a wallet source that owns no chain-state row", async () => {
    const source = await beginWalletSource({
      label: "Ledger empty",
      descriptor: DEMO_WALLET_DESCRIPTOR,
      scriptType: "p2wpkh",
    });

    await expect(removeSource(source.id)).resolves.toBeUndefined();

    expect((await listStoreSources()).map((row) => row.id)).not.toContain(
      source.id,
    );
  });

  it("leaves the ledger and writes no tombstone or group when a wallet is removed", async () => {
    const source = await beginWalletSource({
      label: "Ledger moved",
      descriptor: DEMO_WALLET_DESCRIPTOR,
      scriptType: "p2wpkh",
    });
    const events = makeDemoLedgerEvents();
    const [attributed, deleted] = events;

    await ledgerRepository.upsertEvents([
      { ...attributed, sourceId: source.id, sourceLabel: "Ledger moved" },
      ...events.slice(1).map((event) => ({
        ...event,
        sourceId: "src_strike",
        sourceLabel: "Strike account",
      })),
    ]);
    await deleteStoredLedgerEvent(deleted.id);

    const groups = [makeTransferGroup({ id: "grp_removal_witness" })];
    await db["transfer-groups"].bulkPut(groups);

    const ledgerBefore = await ledgerRepository.listEvents();
    const tombstonesBefore = await listDeletedEvents();

    await removeSource(source.id);

    expect(ledgerBefore.some((event) => event.sourceId === source.id)).toBe(
      true,
    );
    expect(await ledgerRepository.listEvents()).toEqual(ledgerBefore);
    expect(await listDeletedEvents()).toEqual(tombstonesBefore);
    expect(await listGroups()).toEqual(groups);
  });

  it("swallows a failing chain-state delete and still removes the source", async () => {
    const source = await beginWalletSource({
      label: "Ledger stubborn",
      descriptor: DEMO_WALLET_DESCRIPTOR,
      scriptType: "p2wpkh",
    });
    const removeChainState = vi
      .spyOn(chainStateRepository, "removeWalletChainState")
      .mockRejectedValueOnce(new Error("quota exceeded"));

    await expect(removeSource(source.id)).resolves.toBeUndefined();

    expect(removeChainState).toHaveBeenCalledWith(source.id);
    expect((await listStoreSources()).map((row) => row.id)).not.toContain(
      source.id,
    );
    removeChainState.mockRestore();
  });

  it("names the steps already forgotten when a later step fails", async () => {
    const source = await addSource({ kind: "strike", label: "Partial" });

    await saveStrikeKey(source.id, "fake-strike-key-for-tests");
    rememberStrikeKey(source.id, "fake-session-key-for-tests");
    await saveStatements([
      {
        sourceId: source.id,
        fileName: "strike-2025-09.csv",
        format: "strike",
        importedAt: 1_700_000_300_000,
        period: null,
        unrecognisedRows: [],
      },
    ]);
    const forgetStatements = vi
      .spyOn(statementRepository, "forgetStatementsForSource")
      .mockRejectedValueOnce(new Error("quota exceeded"));

    try {
      const failure = await removeSource(source.id).catch(
        (error: unknown) => error,
      );

      expect(failure).toBeInstanceOf(SourceRemovalError);
      expect(
        failure instanceof SourceRemovalError ? failure.removed : [],
      ).toEqual(["strikeKey", "sessionStrikeKey"]);
    } finally {
      forgetStatements.mockRestore();
    }

    expect(await readStrikeKey(source.id)).toBeNull();
    expect(readSessionStrikeKey(source.id)).toBeNull();
    expect((await listStatements()).map((row) => row.sourceId)).toContain(
      source.id,
    );
    expect((await listStoreSources()).map((row) => row.id)).toContain(
      source.id,
    );
  });

  it("does not claim the chain state when its removal failed and was swallowed", async () => {
    const source = await beginWalletSource({
      label: "Ledger partial",
      descriptor: DEMO_WALLET_DESCRIPTOR,
      scriptType: "p2wpkh",
    });
    const removeChainState = vi
      .spyOn(chainStateRepository, "removeWalletChainState")
      .mockRejectedValueOnce(new Error("quota exceeded"));
    const removeRow = vi
      .spyOn(sourceRepository, "removeSource")
      .mockRejectedValueOnce(new Error("quota exceeded"));

    try {
      const failure = await removeSource(source.id).catch(
        (error: unknown) => error,
      );

      expect(failure).toBeInstanceOf(SourceRemovalError);
      expect(
        failure instanceof SourceRemovalError ? failure.removed : [],
      ).toEqual([
        "strikeKey",
        "sessionStrikeKey",
        "statements",
        "reconciliation",
      ]);
    } finally {
      removeChainState.mockRestore();
      removeRow.mockRestore();
    }

    expect((await listStoreSources()).map((row) => row.id)).toContain(
      source.id,
    );
  });
});

describe("recordDelivery", () => {
  it("advances only lastSyncedAt and updatedAt, keeping the stored kind and descriptor", async () => {
    await db.sources.put({
      id: "src_legacy",
      kind: "strike-csv",
      label: "Old strike",
      status: "active",
      lastSyncedAt: 1_000,
      lastError: null,
      createdAt: 10,
      updatedAt: 20,
      descriptor: "zpub-preserved",
    });

    await recordDelivery("src_legacy", 2_000);

    const stored = await db.sources.get("src_legacy");

    expect(stored).toMatchObject({
      id: "src_legacy",
      kind: "strike-csv",
      label: "Old strike",
      status: "active",
      lastError: null,
      createdAt: 10,
      updatedAt: 2_000,
      lastSyncedAt: 2_000,
      descriptor: "zpub-preserved",
    });
  });

  it("never moves the stamp backwards", async () => {
    await db.sources.put({
      id: "src_strike",
      kind: "strike",
      label: "Strike",
      status: "active",
      lastSyncedAt: 5_000,
      lastError: null,
      createdAt: 10,
      updatedAt: 5_000,
    });

    await recordDelivery("src_strike", 1_000);

    expect((await db.sources.get("src_strike"))?.lastSyncedAt).toBe(5_000);
  });

  it("does nothing for a source that no longer exists", async () => {
    await expect(recordDelivery("src_missing", 1_000)).resolves.toBeUndefined();

    expect(await db.sources.toCollection().primaryKeys()).not.toContain(
      "src_missing",
    );
  });

  it("reads a stored legacy kind as strike without writing it back", async () => {
    await db.sources.put({
      id: "src_legacy",
      kind: "strike-api",
      label: "Old strike",
      status: "active",
      lastSyncedAt: null,
      lastError: null,
      createdAt: 1,
      updatedAt: 1,
    });

    expect(
      (await listSources()).find((source) => source.id === "src_legacy")?.kind,
    ).toBe("strike");
    expect((await db.sources.get("src_legacy"))?.kind).toBe("strike-api");
  });

  it("rejects a stored kind it does not know", async () => {
    await db.sources.put({
      id: "src_broken",
      kind: "carrier-pigeon",
      label: "Broken",
      status: "active",
      lastSyncedAt: null,
      lastError: null,
      createdAt: 1,
      updatedAt: 1,
    } as never);

    await expect(listSources()).rejects.toThrow();
  });

  it("keeps forgetting a key separate from the source", async () => {
    await saveStrikeKey("src_strike", "fake-strike-key-for-strike");

    await forgetStrikeKey("src_strike");

    expect((await listStoreSources()).map((source) => source.id)).toContain(
      "src_strike",
    );
  });
});
