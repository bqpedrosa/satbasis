import type { LedgerEvent, Source } from "@satbasis/core";
import {
  deriveAddress,
  LEDGER_EVENT_ID_NAMESPACE,
  makeLedgerEventId,
  parseCoinbaseCsv,
} from "@satbasis/core";
import {
  COINBASE_CSV_EXPORT,
  DEMO_BIP44_XPUB_DESCRIPTOR,
  DEMO_BIP86_XPUB_DESCRIPTOR,
} from "@satbasis/core/fixtures";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { LOCALE_COOKIE } from "@/i18n";
import {
  getPreferences,
  resetPreferences,
  setCurrency,
  setLastBackupAt,
  subscribeToLocalDataRestored,
  writeLocaleCookie,
} from "@/lib";
import {
  type BackupPayload,
  createBackup,
  decryptBackup,
  readBackupHeader,
} from "@/lib/backup";
import {
  deleteStoredLedgerEvent,
  depositRepository,
  ledgerRepository,
  listDeletedEvents,
  listStatements,
  readStrikeKey,
  saveStatements,
  sourceRepository,
  statementRepository,
  strikeKeyRepository,
} from "@/lib/db";
import { DATABASE_NAME, DEMO_DATABASE_NAME, db } from "@/lib/db/client";
import {
  frameHeader,
  makeAcquisitionEvent,
  makeBackupPayload,
  makeDeposit,
  makeLedgerEvents,
  makeSelfTransferInEvent,
  makeSelfTransferOutEvent,
  makeSource,
  makeStatementRecord,
  makeTransferGroup,
  replaceHeader,
  replaceHeaderText,
  tamperExportedAt,
  tamperHeaderValue,
  tamperIterations,
  tamperVersion,
} from "../../test/backup-fixtures";
import {
  closeDemoStores,
  openDemoGraph,
  openRawDatabase,
  seedDemoAndRealStores,
  snapshotDatabase,
} from "../../test/demo-store";
import { BACKUP_FORMAT_VERSION, encryptBackup } from "./codec";
import {
  type RestoreDeps,
  RestoreError,
  type RestoreFailure,
  restoreBackup,
} from "./restore";

const PASSPHRASE = "correct horse battery staple";
const ITERATIONS = 1_000;
const PRE_RESTORE_BACKUP_AT = 1_600_000_000_000;
const FILE_EXPORTED_AT = 1_700_000_000_000;
const FILE_NAME = "satbasis-backup-2023-11-14.satbasis";
const LOCALE_VALUE = "en";
const THEME_KEY = "theme";
const THEME_VALUE = "dark";

const V1_SALT = new Uint8Array(16).fill(7);
const V1_IV = new Uint8Array(12).fill(9);
const ENCODER = new TextEncoder();

const base64 = (bytes: Uint8Array): string =>
  btoa(String.fromCharCode(...bytes));

const frameVersionOneHeader = (headerBytes: Uint8Array): Uint8Array => {
  const frame = new Uint8Array(4 + headerBytes.length);

  new DataView(frame.buffer).setUint32(0, headerBytes.length, false);
  frame.set(headerBytes, 4);

  return frame;
};

const makeLegacyBackup = async (
  version: number,
  payload: object,
): Promise<Uint8Array> => {
  const headerBytes = ENCODER.encode(
    JSON.stringify({
      version,
      kdf: { id: "PBKDF2-HMAC-SHA256", iterations: ITERATIONS },
      salt: base64(V1_SALT),
      iv: base64(V1_IV),
      exportedAt: FILE_EXPORTED_AT,
    }),
  );
  const material = await crypto.subtle.importKey(
    "raw",
    ENCODER.encode(PASSPHRASE),
    "PBKDF2",
    false,
    ["deriveKey"],
  );
  const key = await crypto.subtle.deriveKey(
    { name: "PBKDF2", salt: V1_SALT, iterations: ITERATIONS, hash: "SHA-256" },
    material,
    { name: "AES-GCM", length: 256 },
    false,
    ["encrypt"],
  );
  const ciphertext = new Uint8Array(
    await crypto.subtle.encrypt(
      {
        name: "AES-GCM",
        iv: V1_IV,
        additionalData: headerBytes,
      },
      key,
      ENCODER.encode(JSON.stringify(payload)),
    ),
  );
  const framed = frameVersionOneHeader(headerBytes);
  const bytes = new Uint8Array(framed.length + ciphertext.length);

  bytes.set(framed, 0);
  bytes.set(ciphertext, framed.length);

  return bytes;
};

const byId = <T extends { id: string }>(left: T, right: T): number =>
  left.id.localeCompare(right.id);

const sortById = <T extends { id: string }>(records: readonly T[]): T[] =>
  [...records].sort(byId);

const sortEvents = (events: readonly LedgerEvent[]): LedgerEvent[] =>
  sortById(events);

const sortSources = (sources: readonly Source[]): Source[] => sortById(sources);

const normalize = (payload: BackupPayload): BackupPayload => ({
  events: sortEvents(payload.events),
  deposits: [...payload.deposits].sort((left, right) =>
    left.transactionId.localeCompare(right.transactionId),
  ),
  sources: sortSources(payload.sources),
  strikeKeys: [...payload.strikeKeys].sort((left, right) =>
    left.sourceId.localeCompare(right.sourceId),
  ),
  groups: payload.groups,
  deletedEvents: payload.deletedEvents,
  statements: payload.statements,
  preferences: payload.preferences,
});

const failureOf = async (
  restore: Promise<unknown>,
): Promise<RestoreFailure> => {
  try {
    await restore;
  } catch (error) {
    if (error instanceof RestoreError) {
      return error.reason;
    }

    throw error;
  }

  throw new Error("the restore did not fail");
};

const wipe = async (): Promise<void> => {
  await ledgerRepository.clear();
  await db.deposits.clear();
  await sourceRepository.clear();
  await strikeKeyRepository.clear();
  await statementRepository.clear();
  resetPreferences();
};

const state = async () => ({
  events: sortEvents(await ledgerRepository.listEvents()),
  deposits: await depositRepository.listDeposits(),
  sources: sortSources(await sourceRepository.listSources()),
  descriptors: await sourceRepository.listWalletDescriptors(),
  strikeKey: await readStrikeKey("src_strike"),
  statements: await listStatements(),
  preferences: getPreferences(),
});

const seedStores = async (): Promise<void> => {
  await ledgerRepository.upsertEvents(makeLedgerEvents());
  await depositRepository.upsertDeposits([makeDeposit()]);
  await sourceRepository.saveWalletSource({
    source: makeSource(),
    descriptor: "zpub-test-descriptor",
  });
  await sourceRepository.upsertSources([
    makeSource({ id: "src_strike", kind: "strike", label: "Strike" }),
  ]);
  await strikeKeyRepository.saveStrikeKey("src_strike", "strike-key-secret");
  setCurrency("EUR");
  setLastBackupAt(PRE_RESTORE_BACKUP_AT);
};

const exportSeeded = async (): Promise<Uint8Array> => {
  const { bytes } = await createBackup(PASSPHRASE, {
    iterations: ITERATIONS,
    now: FILE_EXPORTED_AT,
  });

  return bytes;
};

const encryptPayload = (payload: BackupPayload): Promise<Uint8Array> =>
  encryptBackup(payload, PASSPHRASE, {
    iterations: ITERATIONS,
    now: FILE_EXPORTED_AT,
  });

const restoreFile = (
  bytes: Uint8Array,
  overrides: Partial<RestoreDeps> = {},
): Promise<void> =>
  restoreBackup(bytes, PASSPHRASE, { download: vi.fn(), ...overrides });

const randomBytes = (): Uint8Array =>
  Uint8Array.from({ length: 48 }, (_, index) => (index * 37 + 11) % 256);

beforeEach(wipe);

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe("restoreBackup away from the UI", () => {
  it("restores the whole payload a valid backup carries", async () => {
    await seedStores();
    const bytes = await exportSeeded();
    await wipe();

    await restoreFile(bytes);

    expect(sortEvents(await ledgerRepository.listEvents())).toEqual(
      sortEvents(makeLedgerEvents()),
    );
    expect(await depositRepository.listDeposits()).toEqual([makeDeposit()]);
    expect(sortSources(await sourceRepository.listSources())).toEqual(
      sortSources([
        makeSource(),
        makeSource({ id: "src_strike", kind: "strike", label: "Strike" }),
      ]),
    );
    expect(await sourceRepository.listWalletDescriptors()).toEqual([
      {
        sourceId: "src_wallet",
        descriptor: "zpub-test-descriptor",
        createdAt: 1_700_000_000_000,
        scriptType: "p2wpkh",
      },
    ]);
    expect(await readStrikeKey("src_strike")).toBe("strike-key-secret");
    expect(await readStrikeKey("src_wallet")).toBeNull();
    expect(getPreferences()).toEqual({
      currency: "EUR",
      lastBackupAt: FILE_EXPORTED_AT,
    });
  });

  it("carries a legacy wallet's script type through export and restore", async () => {
    await sourceRepository.saveWalletSource({
      source: makeSource({ id: "src_legacy", label: "Old wallet" }),
      descriptor: DEMO_BIP44_XPUB_DESCRIPTOR,
      scriptType: "p2pkh",
    });
    const bytes = await exportSeeded();
    const payload = await decryptBackup(bytes, PASSPHRASE);

    expect(payload.sources).toContainEqual(
      expect.objectContaining({
        id: "src_legacy",
        scriptType: "p2pkh",
      }),
    );

    await wipe();
    await restoreFile(bytes);

    const [record] = await sourceRepository.listWalletDescriptors();

    expect(record).toEqual({
      sourceId: "src_legacy",
      descriptor: DEMO_BIP44_XPUB_DESCRIPTOR,
      createdAt: 1_700_000_000_000,
      scriptType: "p2pkh",
    });
    expect(
      deriveAddress(
        { descriptor: record?.descriptor ?? "", accountType: "legacy" },
        0,
        0,
      ).address,
    ).toBe("1LqBGSKuX5yYUonjxT5qGfpUsXKYYWeabA");
  });

  it("carries a taproot wallet's script type through export and restore", async () => {
    await sourceRepository.saveWalletSource({
      source: makeSource({ id: "src_taproot", label: "Taproot wallet" }),
      descriptor: DEMO_BIP86_XPUB_DESCRIPTOR,
      scriptType: "p2tr",
    });
    const bytes = await exportSeeded();
    const payload = await decryptBackup(bytes, PASSPHRASE);

    expect(payload.sources).toContainEqual(
      expect.objectContaining({
        id: "src_taproot",
        scriptType: "p2tr",
      }),
    );

    await wipe();
    await restoreFile(bytes);

    const [record] = await sourceRepository.listWalletDescriptors();

    expect(record).toEqual({
      sourceId: "src_taproot",
      descriptor: DEMO_BIP86_XPUB_DESCRIPTOR,
      createdAt: 1_700_000_000_000,
      scriptType: "p2tr",
    });
    expect(
      deriveAddress(
        { descriptor: record?.descriptor ?? "", accountType: "taproot" },
        0,
        0,
      ).address,
    ).toBe("bc1p5cyxnuxmeuwuvkwfem96lqzszd02n6xdcjrs20cac6yqjjwudpxqkedrcr");
  });

  it("restores a pre-field backup's wallet as native segwit", async () => {
    const oldPayload = makeBackupPayload({
      sources: [{ ...makeSource({ id: "src_old" }), descriptor: "zpub-old" }],
    });

    await restoreFile(await encryptPayload(oldPayload));

    expect(await sourceRepository.listWalletDescriptors()).toEqual([
      {
        sourceId: "src_old",
        descriptor: "zpub-old",
        createdAt: 1_700_000_000_000,
        scriptType: "p2wpkh",
      },
    ]);
  });

  it("restores the same state from the same bytes named .satbasis or .zksats", async () => {
    await seedStores();
    const bytes = await exportSeeded();
    const files = [
      new File([new Uint8Array(bytes)], "satbasis-backup-2023-11-14.satbasis"),
      new File([new Uint8Array(bytes)], "zk-sats-backup-2023-11-14.zksats"),
    ];
    const restored: Awaited<ReturnType<typeof state>>[] = [];

    for (const file of files) {
      await wipe();
      await restoreFile(new Uint8Array(await file.arrayBuffer()));
      restored.push(await state());
    }

    expect(restored[0]).toEqual(restored[1]);
    expect(restored[0]?.strikeKey).toBe("strike-key-secret");
    expect(restored[0]?.events).toHaveLength(makeLedgerEvents().length);
  });

  it("restores a coinbase source with its kind, label, stamp and events", async () => {
    const account = makeSource({
      id: "src_coinbase",
      kind: "coinbase",
      label: "Coinbase",
      lastSyncedAt: FILE_EXPORTED_AT - 60_000,
    });
    const { events } = parseCoinbaseCsv(COINBASE_CSV_EXPORT, {
      fileName: "coinbase-transactions.csv",
      sourceId: account.id,
      sourceLabel: account.label,
      now: FILE_EXPORTED_AT,
    });
    await sourceRepository.upsertSources([account]);
    await ledgerRepository.upsertEvents(events);

    const bytes = await exportSeeded();
    await wipe();
    await restoreFile(bytes);

    expect(await sourceRepository.listSources()).toEqual([account]);
    expect(sortEvents(await ledgerRepository.listEvents())).toEqual(
      sortEvents(events),
    );
    expect(readBackupHeader(bytes).version).toBe(BACKUP_FORMAT_VERSION);
  });

  it("keeps every event and key attached to a source the payload carries", async () => {
    await seedStores();
    const bytes = await exportSeeded();

    await wipe();
    await restoreFile(bytes);

    const sources = await sourceRepository.listSources();
    const sourceIds = new Set(sources.map((source) => source.id));
    const events = await ledgerRepository.listEvents();
    const restored = await createBackup(PASSPHRASE, {
      iterations: ITERATIONS,
      now: FILE_EXPORTED_AT,
    });
    const payload = await decryptBackup(restored.bytes, PASSPHRASE);

    expect(
      events.filter(
        (event) => event.sourceId !== null && !sourceIds.has(event.sourceId),
      ),
    ).toEqual([]);
    expect(
      payload.events.every(
        (event) =>
          event.sourceId === null ||
          payload.sources.some((source) => source.id === event.sourceId),
      ),
    ).toBe(true);
    expect(
      payload.strikeKeys.every((key) =>
        payload.sources.some((source) => source.id === key.sourceId),
      ),
    ).toBe(true);
  });

  it("accepts a v1 file whose sources carry the legacy kind strings", async () => {
    const legacyPayload = {
      ...makeBackupPayload(),
      sources: [
        {
          ...makeSource({ id: "src_strike", kind: "strike", label: "Strike" }),
          kind: "strike-api",
        },
        {
          ...makeSource({
            id: "src_csv",
            kind: "strike",
            label: "Statements",
          }),
          kind: "strike-csv",
        },
        { ...makeSource(), descriptor: "zpub-test-descriptor" },
      ],
      strikeKeys: [
        { sourceId: "src_strike", key: "legacy-api-key" },
        { sourceId: "src_csv", key: "legacy-csv-key" },
      ],
    } as unknown as BackupPayload;

    await restoreFile(await encryptPayload(legacyPayload));

    const sources = sortSources(await sourceRepository.listSources());

    expect(sources.map((source) => source.kind)).toEqual([
      "strike",
      "strike",
      "wallet",
    ]);
    expect(await readStrikeKey("src_strike")).toBe("legacy-api-key");
    expect(await readStrikeKey("src_csv")).toBe("legacy-csv-key");
    expect(await sourceRepository.listWalletDescriptors()).toEqual([
      {
        sourceId: "src_wallet",
        descriptor: "zpub-test-descriptor",
        createdAt: 1_700_000_000_000,
        scriptType: "p2wpkh",
      },
    ]);

    const reexport = await createBackup(PASSPHRASE, {
      iterations: ITERATIONS,
      now: FILE_EXPORTED_AT,
    });
    const payload = await decryptBackup(reexport.bytes, PASSPHRASE);

    expect(readBackupHeader(reexport.bytes).version).toBe(
      BACKUP_FORMAT_VERSION,
    );
    expect(BACKUP_FORMAT_VERSION).toBe(7);
    expect(
      payload.sources.every(
        (source) => source.kind === "strike" || source.kind === "wallet",
      ),
    ).toBe(true);
    expect(payload.strikeKeys).toEqual(
      expect.arrayContaining([
        { sourceId: "src_strike", key: "legacy-api-key" },
        { sourceId: "src_csv", key: "legacy-csv-key" },
      ]),
    );
  });

  it("C4 — restores legacy version-1, version-2 and version-3 files", async () => {
    const { groups: _groups, ...versionOnePayload } = makeBackupPayload();
    const { deletedEvents: _deletedEvents, ...versionTwoPayload } =
      makeBackupPayload();
    const { statements: _statements, ...versionThreePayload } =
      makeBackupPayload();
    const files = [
      { version: 1, payload: versionOnePayload },
      { version: 2, payload: versionTwoPayload },
      { version: 3, payload: versionThreePayload },
    ];

    for (const { version, payload } of files) {
      const bytes = await makeLegacyBackup(version, payload);

      expect(readBackupHeader(bytes).version).toBe(version);

      await restoreFile(bytes);

      expect(sortEvents(await ledgerRepository.listEvents())).toEqual(
        sortEvents(payload.events),
      );
      await wipe();
    }
  });

  it("restores a version-1 file with no groups", async () => {
    await seedStores();
    const { groups: _groups, ...versionOnePayload } = makeBackupPayload();
    const bytes = await makeLegacyBackup(1, versionOnePayload);

    expect(readBackupHeader(bytes).version).toBe(1);

    await restoreFile(bytes);

    expect(sortEvents(await ledgerRepository.listEvents())).toEqual(
      sortEvents(versionOnePayload.events),
    );
    expect(await ledgerRepository.listGroups()).toEqual([]);
  });

  it("C12 — restores a version-2 file, which carries groups and no tombstones", async () => {
    await seedStores();
    const { deletedEvents: _deletedEvents, ...versionTwoPayload } =
      makeBackupPayload();
    const bytes = await makeLegacyBackup(2, versionTwoPayload);

    expect(readBackupHeader(bytes).version).toBe(2);

    await restoreFile(bytes);

    expect(sortEvents(await ledgerRepository.listEvents())).toEqual(
      sortEvents(versionTwoPayload.events),
    );
    expect(await ledgerRepository.listGroups()).toEqual([]);
    expect(await listDeletedEvents()).toEqual([]);
  });

  it("C4 — carries tombstone provenance through the .satbasis round trip and writes back exactly the file's", async () => {
    await seedStores();
    const tombstones = [
      {
        id: "evt_deleted_earlier",
        deletedAt: FILE_EXPORTED_AT - 2_000,
        occurredAt: FILE_EXPORTED_AT - 40_000,
        type: "acquisition" as const,
        sats: 120_000,
        sourceLabel: "Strike",
        description: "Weekly buy",
      },
      {
        id: "evt_deleted_later",
        deletedAt: FILE_EXPORTED_AT - 1_000,
        occurredAt: FILE_EXPORTED_AT - 30_000,
        type: "disposal" as const,
        sats: 0,
        sourceLabel: null,
        description: null,
      },
    ];

    await db["deleted-events"].bulkPut(tombstones);

    const bytes = await exportSeeded();
    const payload = await decryptBackup(bytes, PASSPHRASE);

    expect(readBackupHeader(bytes).version).toBe(7);
    expect(payload.deletedEvents).toEqual(tombstones);

    await wipe();
    await db["deleted-events"].bulkPut([
      { id: "evt_only_on_this_device", deletedAt: 1 },
    ]);
    await restoreFile(bytes);

    expect(await listDeletedEvents()).toEqual(tombstones);
  });

  it("C4 — restores a version-4 file whose legacy tombstones carry no provenance", async () => {
    await seedStores();
    const legacy = [
      { id: "evt_legacy_gone", deletedAt: FILE_EXPORTED_AT - 1_000 },
    ];
    const bytes = await makeLegacyBackup(
      4,
      makeBackupPayload({ deletedEvents: legacy }),
    );

    expect(readBackupHeader(bytes).version).toBe(4);

    await restoreFile(bytes);

    expect(await listDeletedEvents()).toEqual(legacy);
  });

  it("a restore writes a tombstone back with nothing to undo", async () => {
    await seedStores();
    const events = makeLedgerEvents();
    const deleted = events[0];

    if (deleted === undefined) {
      throw new Error("the seeded payload must carry an event");
    }

    const captured = await deleteStoredLedgerEvent(deleted.id);

    if (captured === null) {
      throw new Error("the seeded entry must be captured on delete");
    }

    const bytes = await exportSeeded();
    const payload = await decryptBackup(bytes, PASSPHRASE);

    expect(payload.deletedEvents).toEqual([
      {
        id: deleted.id,
        deletedAt: expect.any(Number),
        occurredAt: captured.occurredAt,
        type: captured.type,
        sats: captured.sats,
        sourceLabel: captured.sourceLabel,
        description: captured.description,
      },
    ]);

    await wipe();
    await restoreFile(bytes);

    expect(await listDeletedEvents()).toEqual(payload.deletedEvents);
    expect(
      (await ledgerRepository.listEvents()).some(
        (event) => event.id === deleted.id,
      ),
    ).toBe(false);
  });

  it("C12 — restores a version-4 file's statement records, field for field", async () => {
    const source = makeSource({
      id: "src_strike_import",
      kind: "strike",
      label: "Strike import",
    });
    const record = makeStatementRecord({
      sourceId: source.id,
      fileName: "strike-2025-10.csv",
      format: "coinbase",
      importedAt: FILE_EXPORTED_AT - 1_000,
      period: {
        from: FILE_EXPORTED_AT - 90_000,
        to: FILE_EXPORTED_AT - 60_000,
      },
      unrecognisedRows: [
        { line: 2, raw: "row,two", reason: "missingAmount" },
        { line: 7, raw: "row,seven", reason: "unrecognisedAsset" },
      ],
    });
    const bytes = await makeLegacyBackup(
      4,
      makeBackupPayload({
        sources: [source],
        strikeKeys: [],
        statements: [record],
      }),
    );

    expect(readBackupHeader(bytes).version).toBe(4);
    expect((await decryptBackup(bytes, PASSPHRASE)).statements).toEqual([
      record,
    ]);

    await restoreFile(bytes);

    expect(await listStatements()).toEqual([record]);
  });

  it("C12 — restores a version-3 file with an empty statement record", async () => {
    await saveStatements([
      makeStatementRecord({ fileName: "only-on-this-device.csv" }),
    ]);
    const { statements: _statements, ...versionThreePayload } =
      makeBackupPayload();
    const bytes = await makeLegacyBackup(3, versionThreePayload);

    expect(readBackupHeader(bytes).version).toBe(3);

    await restoreFile(bytes);

    expect(await listStatements()).toEqual([]);
  });

  it("C13 — replaces the stored statement records with the file's", async () => {
    await saveStatements([
      makeStatementRecord({ fileName: "only-on-this-device.csv" }),
    ]);
    const fileRecord = makeStatementRecord({
      fileName: "from-the-file.csv",
    });

    await restoreFile(
      await encryptPayload(makeBackupPayload({ statements: [fileRecord] })),
    );

    expect(await listStatements()).toEqual([fileRecord]);
  });

  it("C12 — a file carrying no tombstones restores its own contents and writes none", async () => {
    await seedStores();
    const bytes = await exportSeeded();

    await db["deleted-events"].bulkPut([
      { id: "evt_only_on_this_device", deletedAt: 1 },
    ]);
    await restoreFile(bytes);

    expect(await listDeletedEvents()).toEqual([]);
  });

  it("carries groups through the .satbasis round trip", async () => {
    await seedStores();
    const group = makeTransferGroup();

    await ledgerRepository.upsertGroups([group]);

    const bytes = await exportSeeded();
    const payload = await decryptBackup(bytes, PASSPHRASE);

    expect(payload.groups).toEqual([group]);
    expect(readBackupHeader(bytes).version).toBe(BACKUP_FORMAT_VERSION);

    await ledgerRepository.clear();
    await restoreFile(bytes);

    expect(await ledgerRepository.listGroups()).toEqual([group]);
  });

  it("C21 — carries a migrated wallet-spend outflow through the .satbasis round trip", async () => {
    await seedStores();
    const txid = "a1".repeat(32);
    const externalId = `src_wallet:${txid}`;
    const outflow = makeSelfTransferOutEvent({
      id: makeLedgerEventId(LEDGER_EVENT_ID_NAMESPACE.walletSpend, externalId),
      occurredAt: 1_700_000_000_000,
      sats: 51_000,
      feeSats: 1_000,
      sourceId: "src_wallet",
      sourceLabel: "Ledger",
      externalId,
      txid,
    });

    await ledgerRepository.upsertEvents([outflow]);

    const bytes = await exportSeeded();
    const payload = await decryptBackup(bytes, PASSPHRASE);

    expect(payload.events).toEqual(expect.arrayContaining([outflow]));
    expect(readBackupHeader(bytes).version).toBe(BACKUP_FORMAT_VERSION);

    await wipe();
    await restoreFile(bytes);

    expect(await ledgerRepository.listEvents()).toEqual(
      expect.arrayContaining([outflow]),
    );
  });

  it("round-trips a declared disposal at the current format version", async () => {
    await seedStores();
    const declared = makeSelfTransferOutEvent({
      id: "evt_declared_out",
      pairingStatus: "disposed",
      pairedEventId: null,
    });

    await ledgerRepository.upsertEvents([declared]);

    const bytes = await exportSeeded();
    const payload = await decryptBackup(bytes, PASSPHRASE);

    expect(payload.events).toEqual(expect.arrayContaining([declared]));
    expect(readBackupHeader(bytes).version).toBe(BACKUP_FORMAT_VERSION);

    await wipe();
    await restoreFile(bytes);

    expect(await ledgerRepository.listEvents()).toEqual(
      expect.arrayContaining([declared]),
    );
  });

  it("drops a group whose members the file does not carry", async () => {
    await seedStores();

    const bytes = await encryptPayload(
      makeBackupPayload({
        groups: [
          makeTransferGroup({ id: "grp_missing_member" }),
          makeTransferGroup({
            id: "grp_orphan",
            outflowEventIds: ["evt_not_in_the_file"],
          }),
        ],
      }),
    );

    await restoreFile(bytes);

    expect(await ledgerRepository.listGroups()).toEqual([
      makeTransferGroup({ id: "grp_missing_member" }),
    ]);
  });

  it("derives with the iteration count the header records", async () => {
    await seedStores();
    const { bytes } = await createBackup(PASSPHRASE, {
      iterations: 4_000,
      now: FILE_EXPORTED_AT,
    });
    await wipe();

    expect(readBackupHeader(bytes).kdf.iterations).toBe(4_000);
    await restoreFile(bytes);

    expect(await depositRepository.listDeposits()).toEqual([makeDeposit()]);
  });
});

describe("restoreBackup file validation", () => {
  const corruptFiles = async (): Promise<
    [string, Uint8Array, RestoreFailure][]
  > => {
    const bytes = await exportSeeded();

    return [
      ["zero bytes", new Uint8Array(), "corrupt"],
      ["two bytes", bytes.slice(0, 2), "corrupt"],
      [
        "a length prefix larger than the file",
        Uint8Array.from([0, 0, 0, 10, 1, 2]),
        "corrupt",
      ],
      ["a header that is not JSON", frameHeader("not json"), "corrupt"],
      ["bytes that are not a backup", randomBytes(), "corrupt"],
      [
        "a ciphertext truncated by one byte",
        bytes.slice(0, bytes.length - 1),
        "unreadable",
      ],
    ];
  };

  it("refuses a corrupt or truncated file and changes nothing", async () => {
    await seedStores();
    const before = await state();

    for (const [label, bytes, reason] of await corruptFiles()) {
      const download = vi.fn();

      expect([
        label,
        await failureOf(restoreFile(bytes, { download })),
      ]).toEqual([label, reason]);
      expect(download).not.toHaveBeenCalled();
      expect(await state()).toEqual(before);
    }
  });

  it("refuses a corrupt file named .satbasis or .zksats without writing or downloading", async () => {
    await seedStores();
    const before = await state();
    const bytes = new Uint8Array([0, 0, 0, 10, 1, 2]);

    for (const name of ["broken.satbasis", "broken.zksats"]) {
      const file = new File([bytes], name);
      const download = vi.fn();
      const reason = await failureOf(
        restoreFile(new Uint8Array(await file.arrayBuffer()), { download }),
      );

      expect([name, reason]).toEqual([name, "corrupt"]);
      expect(download).not.toHaveBeenCalled();
      expect(await state()).toEqual(before);
    }
  });

  it("refuses a file whose header was tampered with and changes nothing", async () => {
    await seedStores();
    const bytes = await exportSeeded();
    const { bytes: loweredBytes } = await createBackup(PASSPHRASE, {
      iterations: 9_000,
      now: FILE_EXPORTED_AT,
    });
    const before = await state();
    const tampered: [string, Uint8Array, RestoreFailure][] = [
      [
        "kdf iterations",
        tamperIterations(bytes, ITERATIONS, 9_000),
        "unreadable",
      ],
      [
        "a lowered kdf iteration count",
        tamperIterations(loweredBytes, 9_000, 1_000),
        "unreadable",
      ],
      [
        "kdf identifier",
        replaceHeaderText(bytes, (header) =>
          header.replace("PBKDF2-HMAC-SHA256", "PBKDF2-HMAC-SHA512"),
        ),
        "corrupt",
      ],
      ["exportedAt", tamperExportedAt(bytes), "unreadable"],
      ["salt", tamperHeaderValue(bytes, "salt"), "unreadable"],
      ["iv", tamperHeaderValue(bytes, "iv"), "unreadable"],
    ];

    for (const [label, file, reason] of tampered) {
      const download = vi.fn();

      expect([label, await failureOf(restoreFile(file, { download }))]).toEqual(
        [label, reason],
      );
      expect(download).not.toHaveBeenCalled();
      expect(await state()).toEqual(before);
    }
  });

  it("reports a header above the KDF bound as corrupt", async () => {
    await seedStores();
    const bytes = await exportSeeded();
    const before = await state();
    const download = vi.fn();
    const replaceStores = vi.fn();
    const setPreferences = vi.fn();
    const deriveKey = vi.spyOn(crypto.subtle, "deriveKey");
    const invalidHeaders: [string, Uint8Array][] = [
      [
        "iterations above the bound",
        replaceHeader(bytes, (header) => ({
          ...header,
          kdf: { id: "PBKDF2-HMAC-SHA256", iterations: 2_000_001 },
        })),
      ],
      [
        "a salt shorter than 16 bytes",
        replaceHeader(bytes, (header) => ({
          ...header,
          salt: base64(new Uint8Array(15)),
        })),
      ],
      [
        "an IV shorter than 12 bytes",
        replaceHeader(bytes, (header) => ({
          ...header,
          iv: base64(new Uint8Array(11)),
        })),
      ],
    ];

    for (const [label, file] of invalidHeaders) {
      expect([
        label,
        await failureOf(
          restoreFile(file, { download, replaceStores, setPreferences }),
        ),
      ]).toEqual([label, "corrupt"]);
    }

    expect(download).not.toHaveBeenCalled();
    expect(replaceStores).not.toHaveBeenCalled();
    expect(setPreferences).not.toHaveBeenCalled();
    expect(deriveKey).not.toHaveBeenCalled();
    expect(await state()).toEqual(before);
  });

  it("refuses a format version it does not understand in its own words", async () => {
    await seedStores();
    const bytes = await exportSeeded();
    const before = await state();

    const version = await failureOf(restoreFile(tamperVersion(bytes)));
    const corrupt = await failureOf(restoreFile(frameHeader("not json")));

    expect(version).toBe("unsupported-version");
    expect(corrupt).toBe("corrupt");
    expect(version).not.toBe(corrupt);
    expect(await state()).toEqual(before);
  });

  it("refuses an insecure context without a safety export or a store change", async () => {
    await seedStores();
    const bytes = await exportSeeded();
    const before = await state();
    const download = vi.fn();
    const replaceStores = vi.fn();
    const setPreferences = vi.fn();

    vi.stubGlobal("crypto", { subtle: undefined });

    expect(
      await failureOf(
        restoreFile(bytes, {
          download,
          replaceStores,
          setPreferences,
        }),
      ),
    ).toBe("insecure-context");
    expect(download).not.toHaveBeenCalled();
    expect(replaceStores).not.toHaveBeenCalled();
    expect(setPreferences).not.toHaveBeenCalled();
    expect(await state()).toEqual(before);
  });

  it("refuses a wrong passphrase without a safety export", async () => {
    await seedStores();
    const bytes = await exportSeeded();
    const before = await state();
    const download = vi.fn();

    expect(
      await failureOf(
        restoreBackup(bytes, "the wrong passphrase", { download }),
      ),
    ).toBe("unreadable");
    expect(download).not.toHaveBeenCalled();
    expect(await state()).toEqual(before);
  });

  it("refuses a payload that decrypts but does not match the schemas", async () => {
    await seedStores();
    const before = await state();
    const invalid = [
      makeBackupPayload({
        events: [
          {
            ...makeAcquisitionEvent(),
            type: "bogus",
          } as unknown as LedgerEvent,
        ],
      }),
      makeBackupPayload({
        sources: [{ ...makeSource(), kind: "exchange" } as unknown as Source],
      }),
      makeBackupPayload({
        events: [
          {
            ...makeSelfTransferOutEvent(),
            pairingStatus: "lost",
          } as unknown as LedgerEvent,
        ],
      }),
      {
        ...makeBackupPayload(),
        deposits: [{ transactionId: "txn_incomplete" }],
      } as unknown as BackupPayload,
    ];

    for (const payload of invalid) {
      const download = vi.fn();

      expect(
        await failureOf(
          restoreFile(await encryptPayload(payload), { download }),
        ),
      ).toBe("corrupt");
      expect(download).not.toHaveBeenCalled();
      expect(await state()).toEqual(before);
    }
  });
});

describe("restoreBackup side effects", () => {
  it("downloads an encrypted copy of the current data before the swap", async () => {
    await seedStores();
    const bytes = await exportSeeded();
    const download = vi.fn();

    await restoreFile(bytes, {
      download,
      now: () => FILE_EXPORTED_AT,
      replaceStores: vi.fn(async () => {}),
    });

    expect(download).toHaveBeenCalledTimes(1);

    const [fileName, safetyBytes] = download.mock.calls[0] as [
      string,
      Uint8Array,
    ];
    const safetyCopy = await decryptBackup(safetyBytes, PASSPHRASE);

    expect(fileName).toBe(FILE_NAME);
    expect(normalize(safetyCopy)).toEqual(
      normalize({
        events: makeLedgerEvents(),
        deposits: [makeDeposit()],
        sources: [
          {
            ...makeSource(),
            descriptor: "zpub-test-descriptor",
            scriptType: "p2wpkh",
          },
          makeSource({ id: "src_strike", kind: "strike", label: "Strike" }),
        ],
        strikeKeys: [{ sourceId: "src_strike", key: "strike-key-secret" }],
        groups: [],
        deletedEvents: [],
        statements: [],
        preferences: {
          currency: "EUR",
          lastBackupAt: PRE_RESTORE_BACKUP_AT,
        },
      }),
    );
  });

  it("exports, swaps, then applies the preferences, in that order", async () => {
    await seedStores();
    const bytes = await exportSeeded();
    const calls: string[] = [];
    const download = vi.fn(() => {
      calls.push("download");
    });
    const replaceStores = vi.fn(async () => {
      calls.push("replaceStores");
    });
    const setPreferences = vi.fn(() => {
      calls.push("setPreferences");
    });

    await restoreFile(bytes, {
      download,
      now: () => FILE_EXPORTED_AT,
      replaceStores,
      setPreferences,
    });

    expect(calls).toEqual(["download", "replaceStores", "setPreferences"]);
    expect(setPreferences).toHaveBeenCalledWith({
      currency: "EUR",
      lastBackupAt: FILE_EXPORTED_AT,
    });
  });

  it("reports a failed swap and leaves the preferences alone", async () => {
    await seedStores();
    const bytes = await exportSeeded();
    const before = await state();
    const setPreferences = vi.fn();

    expect(
      await failureOf(
        restoreFile(bytes, {
          replaceStores: vi.fn(async () => {
            throw new Error("quota exceeded");
          }),
          setPreferences,
        }),
      ),
    ).toBe("failed");
    expect(setPreferences).not.toHaveBeenCalled();
    expect(await state()).toEqual(before);
  });

  it("stops before the swap when the safety export cannot be written", async () => {
    await seedStores();
    const bytes = await exportSeeded();
    const before = await state();
    const download = vi.fn();
    const replaceStores = vi.fn(async () => {});

    expect(
      await failureOf(
        restoreFile(bytes, {
          backupDeps: {
            ledger: {
              upsertEvents: async () => {},
              getEvent: async () => undefined,
              listEvents: async () => {
                throw new Error("storage unavailable");
              },
              queryEventPage: async () => ({ data: [], total: 0 }),
              deleteEvents: async () => {},
              restoreEvent: async () => {},
              listDeletedEvents: async () => [],
              upsertGroups: async () => {},
              listGroups: async () => [],
              deleteGroups: async () => {},
              clear: async () => {},
            },
          },
          download,
          replaceStores,
        }),
      ),
    ).toBe("failed");
    expect(download).not.toHaveBeenCalled();
    expect(replaceStores).not.toHaveBeenCalled();
    expect(await state()).toEqual(before);
  });

  it("stops before the swap when the safety copy cannot be downloaded", async () => {
    await seedStores();
    const bytes = await exportSeeded();
    const before = await state();
    const replaceStores = vi.fn(async () => {});

    expect(
      await failureOf(
        restoreFile(bytes, {
          download: () => {
            throw new Error("the browser refused the download");
          },
          replaceStores,
        }),
      ),
    ).toBe("failed");
    expect(replaceStores).not.toHaveBeenCalled();
    expect(await state()).toEqual(before);
  });

  it("keeps a committed swap and the previous preferences when they cannot be written", async () => {
    await seedStores();
    const file = {
      events: [makeAcquisitionEvent({ id: "evt_file", note: "restored" })],
      deposits: [makeDeposit({ transactionId: "txn_file" })],
      sources: [
        {
          ...makeSource({ id: "src_file", label: "Restored wallet" }),
          descriptor: "zpub-file-descriptor",
        },
        makeSource({
          id: "src_file_strike",
          kind: "strike",
          label: "Restored Strike",
        }),
      ],
      strikeKeys: [{ sourceId: "src_file_strike", key: "file-strike-key" }],
      groups: [],
      deletedEvents: [],
      statements: [],
      preferences: { currency: "USD", lastBackupAt: null },
    } satisfies BackupPayload;
    const bytes = await encryptPayload(file);

    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new Error("localStorage is full");
    });

    await expect(restoreFile(bytes)).resolves.toBeUndefined();

    expect(await ledgerRepository.listEvents()).toEqual(file.events);
    expect(await depositRepository.listDeposits()).toEqual(file.deposits);
    expect(sortSources(await sourceRepository.listSources())).toEqual(
      sortSources([
        makeSource({ id: "src_file", label: "Restored wallet" }),
        makeSource({
          id: "src_file_strike",
          kind: "strike",
          label: "Restored Strike",
        }),
      ]),
    );
    expect(await sourceRepository.listWalletDescriptors()).toEqual([
      {
        sourceId: "src_file",
        descriptor: "zpub-file-descriptor",
        createdAt: 1_700_000_000_000,
        scriptType: "p2wpkh",
      },
    ]);
    expect(await readStrikeKey("src_file_strike")).toBe("file-strike-key");
    expect(await readStrikeKey("src_strike")).toBeNull();
    expect(getPreferences()).toEqual({
      currency: "EUR",
      lastBackupAt: PRE_RESTORE_BACKUP_AT,
    });
  });

  it("C8 — notifies listeners once after the committed swap and before preferences", async () => {
    await seedStores();
    const bytes = await exportSeeded();
    const calls: string[] = [];
    const unsubscribe = subscribeToLocalDataRestored(() => {
      calls.push("restore");
    });

    try {
      await restoreFile(bytes, {
        replaceStores: async () => {
          calls.push("swap");
        },
        setPreferences: () => {
          calls.push("preferences");
        },
      });
    } finally {
      unsubscribe();
    }

    expect(calls).toEqual(["swap", "restore", "preferences"]);
  });

  it("C9 — notifies no listener when the restore fails before the swap", async () => {
    await seedStores();
    const bytes = await exportSeeded();
    const listener = vi.fn();
    const unsubscribe = subscribeToLocalDataRestored(listener);

    try {
      await failureOf(restoreFile(tamperVersion(bytes), { download: vi.fn() }));
      expect(
        await failureOf(
          restoreFile(frameHeader("not json"), { download: vi.fn() }),
        ),
      ).toBe("corrupt");
      expect(
        await failureOf(
          restoreBackup(bytes, "the wrong passphrase", { download: vi.fn() }),
        ),
      ).toBe("unreadable");
      expect(
        await failureOf(
          restoreFile(bytes, {
            backupDeps: {
              ledger: {
                upsertEvents: async () => {},
                getEvent: async () => undefined,
                listEvents: async () => {
                  throw new Error("storage unavailable");
                },
                queryEventPage: async () => ({ data: [], total: 0 }),
                deleteEvents: async () => {},
                restoreEvent: async () => {},
                listDeletedEvents: async () => [],
                upsertGroups: async () => {},
                listGroups: async () => [],
                deleteGroups: async () => {},
                clear: async () => {},
              },
            },
            download: vi.fn(),
            replaceStores: vi.fn(async () => {}),
          }),
        ),
      ).toBe("failed");
      expect(
        await failureOf(
          restoreFile(bytes, {
            download: () => {
              throw new Error("the browser refused the download");
            },
            replaceStores: vi.fn(async () => {}),
          }),
        ),
      ).toBe("failed");
      expect(
        await failureOf(
          restoreFile(bytes, {
            replaceStores: async () => {
              throw new Error("quota exceeded");
            },
          }),
        ),
      ).toBe("failed");

      expect(listener).not.toHaveBeenCalled();
    } finally {
      unsubscribe();
    }
  });

  it("C9 — notifies once when the swap committed and applying preferences throws", async () => {
    await seedStores();
    const bytes = await exportSeeded();
    const listener = vi.fn();
    const unsubscribe = subscribeToLocalDataRestored(listener);

    try {
      await expect(
        restoreFile(bytes, {
          replaceStores: async () => {},
          setPreferences: () => {
            throw new Error("localStorage is full");
          },
        }),
      ).resolves.toBeUndefined();
    } finally {
      unsubscribe();
    }

    expect(listener).toHaveBeenCalledTimes(1);
  });

  it("takes the backup age from the header and the currency from the payload", async () => {
    await seedStores();
    const bytes = await exportSeeded();
    const payload = await decryptBackup(bytes, PASSPHRASE);
    await wipe();

    await restoreFile(bytes);

    expect(payload.preferences.lastBackupAt).toBe(PRE_RESTORE_BACKUP_AT);
    expect(readBackupHeader(bytes).exportedAt).toBe(FILE_EXPORTED_AT);
    expect(Object.keys(payload.preferences).sort()).toEqual([
      "currency",
      "lastBackupAt",
    ]);
    expect(getPreferences()).toEqual({
      currency: "EUR",
      lastBackupAt: FILE_EXPORTED_AT,
    });
  });

  it("leaves the locale cookie and the theme untouched", async () => {
    await seedStores();
    const bytes = await exportSeeded();

    writeLocaleCookie(LOCALE_VALUE);
    window.localStorage.setItem(THEME_KEY, THEME_VALUE);

    const cookie = document.cookie;

    expect(cookie).toContain(`${LOCALE_COOKIE}=${LOCALE_VALUE}`);

    await restoreFile(bytes);

    expect(document.cookie).toBe(cookie);
    expect(window.localStorage.getItem(THEME_KEY)).toBe(THEME_VALUE);
  });

  it("C7 — takes no schema version and leaves the price and FX stores in place", async () => {
    await seedStores();
    const bytes = await exportSeeded();
    const payload = await decryptBackup(bytes, PASSPHRASE);
    const verno = db.verno;
    const priceRow = {
      currency: "USD" as const,
      points: [{ timestamp: 1_700_000_000_000, price: 90_000 }],
      fetchedAt: 1_700_000_000_000,
      spotTimestamp: 1_700_000_000_000,
    };

    const fxRow = {
      baseCurrency: "EUR" as const,
      quoteCurrency: "USD" as const,
      points: [{ timestamp: 1_700_000_000_000, rate: 1.1 }],
      fetchedAt: 1_700_000_000_000,
    };

    await db.prices.put(priceRow);
    await db.table("fx-series").put(fxRow);
    await restoreFile(bytes);

    expect(db.verno).toBe(verno);
    expect(db.tables.map((table) => table.name)).toContain("prices");
    expect(await db.prices.get("USD")).toEqual(priceRow);
    expect(Object.hasOwn(payload, "prices")).toBe(false);
    expect(db.tables.map((table) => table.name)).toContain("fx-series");
    expect(await db.table("fx-series").get(["EUR", "USD"])).toEqual(fxRow);
    expect(Object.hasOwn(payload, "fxSeries")).toBe(false);
    expect(Object.hasOwn(payload, "fx-series")).toBe(false);
  });
});

describe("restoreBackup payload fields", () => {
  it("restores every field of every event variant", async () => {
    const payload = makeBackupPayload({
      events: [
        ...makeLedgerEvents(),
        makeSelfTransferOutEvent({
          id: "evt_self_transfer_out_dismissed",
          pairingStatus: "dismissed",
          pairedEventId: null,
        }),
      ],
    });
    const bytes = await encryptPayload(payload);

    await restoreFile(bytes);

    const events = sortEvents(await ledgerRepository.listEvents());

    expect(events).toEqual(sortEvents(payload.events));
    expect(readBackupHeader(bytes).version).toBe(BACKUP_FORMAT_VERSION);

    const acquisition = events.find((event) => event.id === "evt_acquisition");
    const disposal = events.find((event) => event.id === "evt_disposal");
    const transferIn = events.find(
      (event) => event.id === "evt_self_transfer_in",
    );
    const dismissed = events.find(
      (event) => event.id === "evt_self_transfer_out_dismissed",
    );
    const unknown = events.find((event) => event.id === "evt_unknown");

    expect(acquisition).toMatchObject({
      type: "acquisition",
      amountMinor: 3_500,
      basisProvenance: "recorded",
      classification: "salary",
      externalId: "strike_purchase_1",
      feeSats: 240,
    });
    expect(disposal).toMatchObject({
      type: "disposal",
      amountMinor: 2_000,
      basisProvenance: "estimated",
      settlementCurrency: "USD",
    });
    expect(Object.hasOwn(disposal as object, "pairedEventId")).toBe(false);
    expect(transferIn).toMatchObject({
      type: "selfTransferIn",
      pairingStatus: "paired",
      pairedEventId: "evt_self_transfer_out",
      txid: "f".repeat(64),
    });
    expect(dismissed).toMatchObject({
      type: "selfTransferOut",
      pairingStatus: "dismissed",
      pairedEventId: null,
    });
    expect(unknown).toMatchObject({
      type: "unknownBasisAcquisition",
      amountMinor: null,
      basisProvenance: "unknown",
      classification: null,
    });
    expect(Object.hasOwn(unknown as object, "amountMinor")).toBe(true);
  });

  it("restores every field of every deposit", async () => {
    await restoreFile(await encryptPayload(makeBackupPayload()));

    const deposits = await depositRepository.listDeposits();

    expect(deposits).toEqual([makeDeposit()]);
    expect(deposits[0]).toMatchObject({
      transactionId: "txn_deposit_1",
      occurredAt: 1_700_000_200_000,
      settlementCurrency: "USD",
      amountMinor: 1_000,
    });
  });

  it("restores every source field and keeps the descriptor off the list read", async () => {
    const wallet = makeSource();
    const strike = makeSource({
      id: "src_strike",
      kind: "strike",
      label: "Strike",
    });

    await restoreFile(
      await encryptPayload(
        makeBackupPayload({
          sources: [{ ...wallet, descriptor: "zpub-test-descriptor" }, strike],
          strikeKeys: [],
        }),
      ),
    );

    const sources = sortSources(await sourceRepository.listSources());

    expect(sources).toEqual(sortSources([wallet, strike]));
    expect(sources.find((source) => source.id === "src_wallet")).toEqual(
      wallet,
    );
    expect(sources.some((source) => Object.hasOwn(source, "descriptor"))).toBe(
      false,
    );
    expect(await sourceRepository.listWalletDescriptors()).toEqual([
      {
        sourceId: "src_wallet",
        descriptor: "zpub-test-descriptor",
        createdAt: 1_700_000_000_000,
        scriptType: "p2wpkh",
      },
    ]);
  });

  it("writes a file's colliding labels as they stand", async () => {
    const stored = makeSource({
      id: "src_one",
      kind: "strike",
      label: "Strike",
    });
    const colliding = makeSource({
      id: "src_two",
      kind: "strike",
      label: " strike ",
    });

    await restoreFile(
      await encryptPayload(
        makeBackupPayload({ sources: [stored, colliding], strikeKeys: [] }),
      ),
    );

    expect(sortSources(await sourceRepository.listSources())).toEqual(
      sortSources([stored, colliding]),
    );
  });

  it("leaves a source without the descriptor the file omits", async () => {
    await sourceRepository.saveWalletSource({
      source: makeSource(),
      descriptor: "zpub-stored",
    });

    await restoreFile(
      await encryptPayload(makeBackupPayload({ sources: [makeSource()] })),
    );

    expect(await sourceRepository.listWalletDescriptors()).toEqual([]);
    expect(await sourceRepository.listSources()).toEqual([makeSource()]);
  });

  it("restores only the strike keys the file names", async () => {
    const sources = [
      makeSource({ id: "src_strike", kind: "strike", label: "Strike" }),
      makeSource({ id: "src_other", kind: "strike", label: "Other" }),
    ];

    await sourceRepository.upsertSources(sources);
    await strikeKeyRepository.saveStrikeKey("src_strike", "stored-key");
    await strikeKeyRepository.saveStrikeKey("src_other", "other-stored-key");

    await restoreFile(
      await encryptPayload(
        makeBackupPayload({
          sources,
          strikeKeys: [{ sourceId: "src_strike", key: "file-key" }],
        }),
      ),
    );

    expect(await readStrikeKey("src_strike")).toBe("file-key");
    expect(await readStrikeKey("src_other")).toBeNull();
    expect(JSON.stringify(await sourceRepository.listSources())).not.toContain(
      "file-key",
    );
  });

  it("replaces stored records instead of merging them", async () => {
    await ledgerRepository.upsertEvents([
      makeAcquisitionEvent({
        note: "local note",
        classification: "gift",
        updatedAt: 1_500_000_000_000,
      }),
    ]);
    await depositRepository.upsertDeposits([
      makeDeposit({ transactionId: "txn_local" }),
    ]);
    await sourceRepository.upsertSources([makeSource({ id: "src_local" })]);
    await strikeKeyRepository.saveStrikeKey("src_strike", "local-key");

    const fileEvent = makeAcquisitionEvent({
      note: "file note",
      classification: "salary",
      updatedAt: 1_800_000_000_000,
    });
    const fileSource = makeSource({
      id: "src_strike",
      kind: "strike",
      label: "Strike",
    });

    await restoreFile(
      await encryptPayload(
        makeBackupPayload({
          events: [fileEvent],
          deposits: [makeDeposit({ transactionId: "txn_file" })],
          sources: [fileSource],
          strikeKeys: [{ sourceId: "src_strike", key: "file-key" }],
        }),
      ),
    );

    expect(await ledgerRepository.listEvents()).toEqual([fileEvent]);
    expect(await depositRepository.listDeposits()).toEqual([
      makeDeposit({ transactionId: "txn_file" }),
    ]);
    expect(await sourceRepository.listSources()).toEqual([fileSource]);
    expect(await readStrikeKey("src_strike")).toBe("file-key");
    expect(await readStrikeKey("src_local")).toBeNull();
  });
});

describe("restoreBackup with the demo store open", () => {
  it("replaces demo rows only, safety export included, real store byte-identical", async () => {
    await openDemoGraph();
    const client = await import("../db/client");
    const demo = await openRawDatabase(DEMO_DATABASE_NAME);
    const raw = await openRawDatabase(DATABASE_NAME);

    try {
      expect(client.db.name).toBe(DEMO_DATABASE_NAME);

      const { restoreBackup: restoreDemoBackup } = await import("./restore");

      const demoEvents = [
        makeAcquisitionEvent({
          id: "evt_demoonly_acq",
          sourceId: "src_demoonly_strike",
          sourceLabel: "Demo Strike",
          externalId: "demoonly-purchase",
        }),
        makeSelfTransferOutEvent({
          id: "evt_demoonly_out",
          sourceId: "src_demoonly_wallet",
        }),
        makeSelfTransferInEvent({
          id: "evt_demoonly_in",
          sourceId: "src_demoonly_wallet",
          pairedEventId: "evt_demoonly_out",
        }),
      ];
      const seeded = await seedDemoAndRealStores(
        demo,
        raw,
        {
          events: demoEvents,
          deposit: makeDeposit({ transactionId: "txn_demoonly" }),
          wallet: makeSource({
            id: "src_demoonly_wallet",
            kind: "wallet",
            label: "Demo wallet",
          }),
          strike: makeSource({
            id: "src_demoonly_strike",
            kind: "strike",
            label: "Demo Strike",
          }),
          descriptor: "zpub-demoonly",
          group: makeTransferGroup({
            id: "grp_demoonly",
            outflowEventIds: ["evt_demoonly_out"],
            inflowEventIds: ["evt_demoonly_in"],
          }),
          deletedEvents: [
            { id: "evt_demoonly_gone", deletedAt: 1_700_000_400_000 },
          ],
          statement: makeStatementRecord({
            sourceId: "src_demoonly_strike",
            fileName: "demoonly.csv",
          }),
          strikeKey: "demoonly-key",
          chain: {
            token: "demoonly",
            valueSats: 1_000,
            timestamp: 100,
            price: 90_000,
            rate: 1.1,
            coveredAt: 1_760_000_000_000,
          },
        },
        {
          events: [
            makeAcquisitionEvent({
              id: "evt_realonly_acq",
              sourceId: "src_realonly_strike",
              sourceLabel: "Real only Strike",
              externalId: "realonly-purchase",
            }),
          ],
          deposit: makeDeposit({ transactionId: "txn_realonly" }),
          wallet: makeSource({
            id: "src_realonly_wallet",
            kind: "wallet",
            label: "Real only wallet",
          }),
          strike: makeSource({
            id: "src_realonly_strike",
            kind: "strike",
            label: "Real only Strike",
          }),
          descriptor: "zpub-realonly",
          group: makeTransferGroup({
            id: "grp_realonly",
            outflowEventIds: ["evt_realonly_out"],
            inflowEventIds: ["evt_realonly_in"],
          }),
          deletedEvents: [
            { id: "evt_realonly_gone", deletedAt: 1_700_000_500_000 },
          ],
          statement: makeStatementRecord({
            sourceId: "src_realonly_strike",
            fileName: "realonly.csv",
          }),
          strikeKey: "realonly-key",
          chain: {
            token: "realonly",
            valueSats: 2_000,
            blockHeight: 800_001,
            timestamp: 200,
            price: 91_000,
            rate: 1.2,
            coveredAt: 1_760_000_000_001,
          },
        },
      );
      const demoWallet = seeded.demo.wallet;
      const demoStrike = seeded.demo.strike;
      const demoGroup = seeded.demo.group;
      const demoDeleted = seeded.demo.deletedEvents;
      const demoStatement = seeded.demo.statement;
      const demoDeposit = seeded.demo.deposit;
      const demoPrices = seeded.demo.prices;
      const demoFx = seeded.demo.fxSeries;

      const realBefore = await snapshotDatabase(raw);

      const fileEvents = [
        makeAcquisitionEvent({
          id: "evt_fileonly_acq",
          sourceId: "src_fileonly_strike",
          sourceLabel: "File Strike",
          externalId: "fileonly-purchase",
        }),
        makeSelfTransferOutEvent({
          id: "evt_fileonly_out",
          sourceId: "src_fileonly_wallet",
        }),
        makeSelfTransferInEvent({
          id: "evt_fileonly_in",
          sourceId: "src_fileonly_wallet",
          pairedEventId: "evt_fileonly_out",
        }),
      ];
      const fileWallet = makeSource({
        id: "src_fileonly_wallet",
        kind: "wallet",
        label: "File wallet",
      });
      const fileStrike = makeSource({
        id: "src_fileonly_strike",
        kind: "strike",
        label: "File Strike",
      });
      const fileGroup = makeTransferGroup({
        id: "grp_fileonly",
        outflowEventIds: ["evt_fileonly_out"],
        inflowEventIds: ["evt_fileonly_in"],
      });
      const fileDeleted = [
        { id: "evt_fileonly_gone", deletedAt: 1_700_000_600_000 },
      ];
      const fileStatement = makeStatementRecord({
        sourceId: "src_fileonly_strike",
        fileName: "fileonly.csv",
      });
      const fileDeposit = makeDeposit({ transactionId: "txn_fileonly" });
      const filePayload: BackupPayload = {
        events: fileEvents,
        deposits: [fileDeposit],
        sources: [{ ...fileWallet, descriptor: "zpub-fileonly" }, fileStrike],
        strikeKeys: [{ sourceId: "src_fileonly_strike", key: "fileonly-key" }],
        groups: [fileGroup],
        deletedEvents: fileDeleted,
        statements: [fileStatement],
        preferences: { currency: "EUR", lastBackupAt: null },
      };

      const bytes = await encryptPayload(filePayload);
      const download = vi.fn();

      await restoreDemoBackup(bytes, PASSPHRASE, { download });

      expect(download).toHaveBeenCalledOnce();
      const [safetyFileName, safetyBytes] = download.mock.calls[0] as [
        string,
        Uint8Array,
      ];

      expect(safetyFileName).toMatch(/\.satbasis$/);
      const safety = await decryptBackup(safetyBytes, PASSPHRASE);

      expect(sortEvents(safety.events)).toEqual(sortEvents(demoEvents));
      expect(safety.deposits).toEqual([demoDeposit]);
      expect(
        safety.sources.find((source) => source.id === "src_demoonly_wallet"),
      ).toEqual({
        ...demoWallet,
        descriptor: "zpub-demoonly",
        scriptType: "p2wpkh",
      });
      expect(
        safety.sources.find((source) => source.id === "src_demoonly_strike"),
      ).toEqual(demoStrike);
      expect(safety.strikeKeys).toEqual([
        { sourceId: "src_demoonly_strike", key: "demoonly-key" },
      ]);
      expect(safety.groups).toEqual([demoGroup]);
      expect(safety.deletedEvents).toEqual(demoDeleted);
      expect(safety.statements).toEqual([demoStatement]);
      expect(JSON.stringify(safety)).not.toContain("realonly");
      expect(JSON.stringify(safety)).not.toContain("fileonly");

      expect(sortEvents(await demo.table("events").toArray())).toEqual(
        sortEvents(fileEvents),
      );
      expect(await demo.table("deposits").toArray()).toEqual([fileDeposit]);
      expect(sortById(await demo.table("sources").toArray())).toEqual(
        sortById([{ ...fileWallet, descriptor: "zpub-fileonly" }, fileStrike]),
      );
      expect(await demo.table("strike-keys").toArray()).toEqual([
        { sourceId: "src_fileonly_strike", key: "fileonly-key" },
      ]);
      expect(await demo.table("transfer-groups").toArray()).toEqual([
        fileGroup,
      ]);
      expect(await demo.table("deleted-events").toArray()).toEqual(fileDeleted);
      expect(await demo.table("statements").toArray()).toEqual([fileStatement]);
      expect(await demo.table("addresses").toArray()).toEqual([]);
      expect(await demo.table("utxos").toArray()).toEqual([]);
      expect(await demo.table("coverage").toArray()).toEqual([]);
      expect(await demo.table("reconciliations").toArray()).toEqual([]);
      expect(await demo.table("prices").toArray()).toEqual(demoPrices);
      expect(await demo.table("fx-series").toArray()).toEqual(demoFx);

      expect(await snapshotDatabase(raw)).toEqual(realBefore);
    } finally {
      await closeDemoStores([demo, raw]);
    }
  });
});
