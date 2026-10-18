import type {
  AcquisitionEvent,
  DisposalEvent,
  LedgerEvent,
  SelfTransferInEvent,
  SelfTransferOutEvent,
  Source,
  StrikeCsvDeposit,
  UnknownBasisAcquisitionEvent,
} from "@zk-sats/core";
import type { BackupDeps, BackupPayload } from "@/lib/backup";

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
  preferences: { currency: "USD", lastBackupAt: null },
  ...overrides,
});

export const makeBackupDeps = (
  overrides: Partial<BackupDeps> = {},
): BackupDeps => ({
  ledger: {
    upsertEvents: async () => {},
    listEvents: async () => [],
    queryEvents: async () => ({
      data: [],
      pagination: { nextCursor: null, prevCursor: null, hasNextPage: false },
    }),
    clear: async () => {},
  },
  deposits: { upsertDeposits: async () => {}, listDeposits: async () => [] },
  sources: {
    listSources: async () => [],
    listWalletDescriptors: async () => [],
    upsertSources: async () => {},
    saveWalletSource: async () => {},
    removeSource: async () => {},
    clear: async () => {},
  },
  strikeKeys: {
    saveStrikeKey: async () => {},
    readStrikeKey: async () => null,
    forgetStrikeKey: async () => {},
    clear: async () => {},
  },
  getPreferences: () => ({ currency: "USD", lastBackupAt: null }),
  ...overrides,
});
