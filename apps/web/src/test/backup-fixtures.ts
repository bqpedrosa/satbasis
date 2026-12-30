import type {
  AcquisitionEvent,
  DisposalEvent,
  LedgerEvent,
  SelfTransferInEvent,
  SelfTransferOutEvent,
  Source,
  StatementRecord,
  StrikeCsvDeposit,
  TransferGroup,
  UnknownBasisAcquisitionEvent,
} from "@satbasis/core";
import type { BackupDeps, BackupPayload } from "@/lib/backup";

const HEADER_LENGTH_BYTES = 4;

export const headerLength = (bytes: Uint8Array): number =>
  new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength).getUint32(
    0,
    false,
  );

export const headerText = (bytes: Uint8Array): string =>
  new TextDecoder().decode(
    bytes.slice(HEADER_LENGTH_BYTES, HEADER_LENGTH_BYTES + headerLength(bytes)),
  );

export const frameHeader = (header: string): Uint8Array => {
  const headerBytes = new TextEncoder().encode(header);
  const bytes = new Uint8Array(HEADER_LENGTH_BYTES + headerBytes.length);

  new DataView(bytes.buffer).setUint32(0, headerBytes.length, false);
  bytes.set(headerBytes, HEADER_LENGTH_BYTES);

  return bytes;
};

export const replaceHeaderText = (
  bytes: Uint8Array,
  replace: (header: string) => string,
): Uint8Array => {
  const length = headerLength(bytes);
  const replacement = new TextEncoder().encode(replace(headerText(bytes)));

  if (replacement.length !== length) {
    throw new Error("the replacement header must keep its byte length");
  }

  const out = new Uint8Array(bytes.length);

  out.set(bytes.slice(0, HEADER_LENGTH_BYTES), 0);
  out.set(replacement, HEADER_LENGTH_BYTES);
  out.set(
    bytes.slice(HEADER_LENGTH_BYTES + length),
    HEADER_LENGTH_BYTES + length,
  );

  return out;
};

export const replaceHeader = (
  bytes: Uint8Array,
  replace: (header: Record<string, unknown>) => Record<string, unknown>,
): Uint8Array => {
  const header = JSON.parse(headerText(bytes)) as Record<string, unknown>;
  const framed = frameHeader(JSON.stringify(replace(header)));
  const ciphertext = bytes.slice(HEADER_LENGTH_BYTES + headerLength(bytes));
  const out = new Uint8Array(framed.length + ciphertext.length);

  out.set(framed, 0);
  out.set(ciphertext, framed.length);

  return out;
};

export const tamperExportedAt = (bytes: Uint8Array): Uint8Array =>
  replaceHeaderText(bytes, (header) =>
    header.replace(/"exportedAt":(\d+)/, (_match, value: string) => {
      const flipped = value.slice(0, -1) + (value.endsWith("0") ? "1" : "0");

      return `"exportedAt":${flipped}`;
    }),
  );

export const tamperVersion = (bytes: Uint8Array): Uint8Array =>
  replaceHeaderText(bytes, (header) =>
    header.replace('"version":6', '"version":7'),
  );

export const tamperIterations = (
  bytes: Uint8Array,
  from: number,
  to: number,
): Uint8Array =>
  replaceHeaderText(bytes, (header) =>
    header.replace(`"iterations":${from}`, `"iterations":${to}`),
  );

export const tamperHeaderValue = (
  bytes: Uint8Array,
  field: "salt" | "iv",
): Uint8Array =>
  replaceHeaderText(bytes, (header) =>
    header.replace(
      new RegExp(`("${field}":")(.)`),
      (_match, prefix, first) => `${prefix}${first === "A" ? "B" : "A"}`,
    ),
  );

const baseEvent = {
  occurredAt: 1_700_000_000_000,
  updatedAt: 1_700_000_100_000,
  settlementCurrency: "EUR",
  sats: 120_000,
  feeSats: null,
  description: null,
  note: null,
  sourceId: null,
  sourceLabel: null,
  counterparty: null,
  externalId: null,
  txid: null,
};

export const makeAcquisitionEvent = (
  overrides: Partial<AcquisitionEvent> = {},
): AcquisitionEvent => ({
  ...baseEvent,
  id: "evt_acquisition",
  type: "acquisition",
  sats: 120_000,
  feeSats: 240,
  description: "Bought at Strike",
  sourceId: "src_strike",
  sourceLabel: "Strike",
  externalId: "strike_purchase_1",
  amountMinor: 3_500,
  basisProvenance: "recorded",
  classification: "salary",
  ...overrides,
});

export const makeDisposalEvent = (
  overrides: Partial<DisposalEvent> = {},
): DisposalEvent => ({
  ...baseEvent,
  id: "evt_disposal",
  type: "disposal",
  settlementCurrency: "USD",
  amountMinor: 2_000,
  basisProvenance: "estimated",
  ...overrides,
});

export const makeSelfTransferOutEvent = (
  overrides: Partial<SelfTransferOutEvent> = {},
): SelfTransferOutEvent => ({
  ...baseEvent,
  id: "evt_self_transfer_out",
  type: "selfTransferOut",
  sats: 40_000,
  feeSats: null,
  pairingStatus: "pending",
  pairedEventId: null,
  ...overrides,
});

export const makeSelfTransferInEvent = (
  overrides: Partial<SelfTransferInEvent> = {},
): SelfTransferInEvent => ({
  ...baseEvent,
  id: "evt_self_transfer_in",
  type: "selfTransferIn",
  sats: 40_000,
  description: "Arrived at the wallet",
  txid: "f".repeat(64),
  pairingStatus: "paired",
  pairedEventId: "evt_self_transfer_out",
  ...overrides,
});

export const makeUnknownBasisAcquisitionEvent = (
  overrides: Partial<UnknownBasisAcquisitionEvent> = {},
): UnknownBasisAcquisitionEvent => ({
  ...baseEvent,
  id: "evt_unknown",
  type: "unknownBasisAcquisition",
  sats: 5_000,
  amountMinor: null,
  basisProvenance: "unknown",
  classification: null,
  ...overrides,
});

export const makeLedgerEvents = (): LedgerEvent[] => [
  makeAcquisitionEvent(),
  makeDisposalEvent(),
  makeSelfTransferOutEvent(),
  makeSelfTransferInEvent(),
  makeUnknownBasisAcquisitionEvent(),
];

export const makeDeposit = (
  overrides: Partial<StrikeCsvDeposit> = {},
): StrikeCsvDeposit => ({
  transactionId: "txn_deposit_1",
  occurredAt: 1_700_000_200_000,
  settlementCurrency: "USD",
  amountMinor: 1_000,
  ...overrides,
});

export const makeTransferGroup = (
  overrides: Partial<TransferGroup> = {},
): TransferGroup => ({
  id: "grp_backup",
  createdAt: 1_700_000_000_000,
  updatedAt: 1_700_000_000_000,
  outflowEventIds: ["evt_self_transfer_out"],
  inflowEventIds: ["evt_self_transfer_in"],
  redecidedInflowIds: [],
  ...overrides,
});

export const makeStatementRecord = (
  overrides: Partial<StatementRecord> = {},
): StatementRecord => ({
  sourceId: "src_strike",
  fileName: "strike-2025-09.csv",
  format: "strike",
  importedAt: 1_700_000_300_000,
  period: { from: 1_700_000_000_000, to: 1_700_000_200_000 },
  unrecognisedRows: [{ line: 4, raw: "bad,row,4", reason: "invalidAmount" }],
  ...overrides,
});

export const makeSource = (overrides: Partial<Source> = {}): Source => ({
  id: "src_wallet",
  createdAt: 1_700_000_000_000,
  updatedAt: 1_700_000_000_000,
  kind: "wallet",
  label: "Ledger",
  status: "active",
  lastSyncedAt: null,
  lastError: null,
  ...overrides,
});

export const makeBackupPayload = (
  overrides: Partial<BackupPayload> = {},
): BackupPayload => ({
  events: makeLedgerEvents(),
  deposits: [makeDeposit()],
  sources: [{ ...makeSource(), descriptor: "zpub-test-descriptor" }],
  strikeKeys: [],
  groups: [],
  deletedEvents: [],
  statements: [makeStatementRecord()],
  preferences: { currency: "USD", lastBackupAt: null },
  ...overrides,
});

export const makeBackupDeps = (
  overrides: Partial<BackupDeps> = {},
): BackupDeps => ({
  ledger: {
    upsertEvents: async () => {},
    getEvent: async () => undefined,
    listEvents: async () => [],
    deleteEvents: async () => {},
    restoreEvent: async () => {},
    listDeletedEvents: async () => [],
    queryEventPage: async () => ({ data: [], total: 0 }),
    upsertGroups: async () => {},
    listGroups: async () => [],
    deleteGroups: async () => {},
    clear: async () => {},
  },
  deposits: { upsertDeposits: async () => {}, listDeposits: async () => [] },
  sources: {
    listSources: async () => [],
    listWalletDescriptors: async () => [],
    upsertSources: async () => {},
    saveWalletSource: async () => {},
    recordDelivery: async () => {},
    removeSource: async () => {},
    clear: async () => {},
  },
  strikeKeys: {
    saveStrikeKey: async () => {},
    readStrikeKey: async () => null,
    listStrikeKeySourceIds: async () => [],
    forgetStrikeKey: async () => {},
    clear: async () => {},
  },
  statements: {
    saveStatements: async () => {},
    listStatements: async () => [],
    listStatementsForSource: async () => [],
    forgetStatementsForSource: async () => {},
    clear: async () => {},
  },
  getPreferences: () => ({ currency: "USD", lastBackupAt: null }),
  ...overrides,
});
