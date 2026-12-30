import { z } from "zod";

export const LEDGER_EVENT_TYPES = [
  "acquisition",
  "disposal",
  "selfTransferOut",
  "selfTransferIn",
  "unknownBasisAcquisition",
] as const;

export type LedgerEventType = (typeof LEDGER_EVENT_TYPES)[number];

export const LEDGER_ORDERS = ["desc", "asc"] as const;

export type LedgerOrder = (typeof LEDGER_ORDERS)[number];

export const BASIS_PROVENANCES = [
  "unknown",
  "recorded",
  "estimated",
  "user",
  "paired",
] as const;

export type BasisProvenance = (typeof BASIS_PROVENANCES)[number];

export const RECEIPT_CLASSIFICATIONS = [
  "mining",
  "salary",
  "gift",
  "p2p",
  "externalSource",
] as const;

export type ReceiptClassification = (typeof RECEIPT_CLASSIFICATIONS)[number];

export const PAIRING_STATUSES = [
  "pending",
  "paired",
  "unpaired",
  "dismissed",
  "disposed",
] as const;

export type PairingStatus = (typeof PAIRING_STATUSES)[number];

export const ledgerEventBaseSchema = z.object({
  id: z.string().min(1),
  occurredAt: z.number().int(),
  updatedAt: z.number().int(),
  settlementCurrency: z.string().min(1),
  sats: z.number().int().nonnegative(),
  feeSats: z.number().int().nonnegative().nullable(),
  description: z.string().nullable(),
  note: z.string().nullable(),
  sourceId: z.string().nullable(),
  sourceLabel: z.string().nullable(),
  counterparty: z.string().nullable(),
  externalId: z.string().nullable(),
  txid: z.string().nullable(),
});

export const acquisitionEventSchema = ledgerEventBaseSchema.extend({
  type: z.literal("acquisition"),
  amountMinor: z.number().int().nonnegative(),
  basisProvenance: z.enum(BASIS_PROVENANCES),
  classification: z.enum(RECEIPT_CLASSIFICATIONS).nullable(),
});

export const disposalEventSchema = ledgerEventBaseSchema.extend({
  type: z.literal("disposal"),
  amountMinor: z.number().int().nonnegative(),
  basisProvenance: z.enum(BASIS_PROVENANCES),
});

const transferEventShape = {
  pairingStatus: z.enum(PAIRING_STATUSES),
  pairedEventId: z.string().nullable(),
};

export const selfTransferOutEventSchema = ledgerEventBaseSchema.extend({
  type: z.literal("selfTransferOut"),
  ...transferEventShape,
});

export const selfTransferInEventSchema = ledgerEventBaseSchema.extend({
  type: z.literal("selfTransferIn"),
  ...transferEventShape,
});

export const unknownBasisAcquisitionEventSchema = ledgerEventBaseSchema.extend({
  type: z.literal("unknownBasisAcquisition"),
  amountMinor: z.number().int().nonnegative().nullable(),
  basisProvenance: z.enum(BASIS_PROVENANCES),
  classification: z.enum(RECEIPT_CLASSIFICATIONS).nullable(),
});

export const ledgerEventSchema = z.discriminatedUnion("type", [
  acquisitionEventSchema,
  disposalEventSchema,
  selfTransferOutEventSchema,
  selfTransferInEventSchema,
  unknownBasisAcquisitionEventSchema,
]);

export type AcquisitionEvent = z.infer<typeof acquisitionEventSchema>;

export type DisposalEvent = z.infer<typeof disposalEventSchema>;

export type SelfTransferOutEvent = z.infer<typeof selfTransferOutEventSchema>;

export type SelfTransferInEvent = z.infer<typeof selfTransferInEventSchema>;

export type UnknownBasisAcquisitionEvent = z.infer<
  typeof unknownBasisAcquisitionEventSchema
>;

export type TransferEvent = SelfTransferOutEvent | SelfTransferInEvent;

export type LedgerEvent = z.infer<typeof ledgerEventSchema>;

export const SOURCE_KINDS = ["strike", "coinbase", "wallet", "manual"] as const;

export type SourceKind = (typeof SOURCE_KINDS)[number];

export const SOURCE_STATUSES = [
  "active",
  "syncing",
  "error",
  "disconnected",
] as const;

export type SourceStatus = (typeof SOURCE_STATUSES)[number];

export const CHAIN_RELAY_FAILURE_CODES = [
  "CHAIN_UPSTREAM_NOT_ALLOWED",
  "CHAIN_RATE_LIMITED",
  "CHAIN_ORIGIN_FORBIDDEN",
  "CHAIN_UTXO_LIMIT_EXCEEDED",
  "CHAIN_HISTORY_LIMIT_EXCEEDED",
  "CHAIN_UPSTREAM_ERROR",
  "CHAIN_UPSTREAM_TIMEOUT",
  "CHAIN_UPSTREAM_INVALID_PAYLOAD",
  "CHAIN_UPSTREAM_UNREACHABLE",
  "CHAIN_TRANSACTION_NOT_FOUND",
] as const;

export type ChainRelayFailureCode = (typeof CHAIN_RELAY_FAILURE_CODES)[number];

export const SCAN_FAILURE_CODES = [
  ...CHAIN_RELAY_FAILURE_CODES,
  "CHAIN_RELAY_UNREACHABLE",
  "CHAIN_QUERY_FAILED",
  "CHAIN_STATE_WRITE_FAILED",
] as const;

export type ScanFailureCode = (typeof SCAN_FAILURE_CODES)[number];

export const scanFailureCodeSchema = z.enum(SCAN_FAILURE_CODES);

export const isChainRelayFailureCode = (
  code: string,
): code is ChainRelayFailureCode =>
  CHAIN_RELAY_FAILURE_CODES.some((member) => member === code);

export const sourceSchema = z.object({
  id: z.string().min(1),
  createdAt: z.number().int(),
  updatedAt: z.number().int(),
  kind: z.enum(SOURCE_KINDS),
  label: z.string(),
  status: z.enum(SOURCE_STATUSES),
  lastSyncedAt: z.number().int().nullable(),
  lastError: z.string().nullable(),
});

export type Source = z.infer<typeof sourceSchema>;

export const CHAIN_BOUNDARY_STATES = [
  "complete",
  "limitReachedBoundaryUsed",
  "limitReachedBoundaryUnused",
  "inconclusive",
] as const;

export type ChainBoundaryState = (typeof CHAIN_BOUNDARY_STATES)[number];

export const chainScanSchema = z.object({
  gapLimit: z.number().int(),
  scannedAddresses: z.number().int(),
  usedAddresses: z.number().int(),
  boundaryState: z.enum(CHAIN_BOUNDARY_STATES).nullable(),
});

export type ChainScan = z.infer<typeof chainScanSchema>;

export const WALLET_SCAN_STATUSES = ["scanning", "complete", "error"] as const;

export type WalletScanStatus = (typeof WALLET_SCAN_STATUSES)[number];

export const walletScanSchema = z.object({
  status: z.enum(WALLET_SCAN_STATUSES),
  utxoCount: z.number().int(),
  chains: z.object({
    external: chainScanSchema,
    internal: chainScanSchema,
  }),
});

export type WalletScan = z.infer<typeof walletScanSchema>;

export const SCRIPT_TYPES = ["p2wpkh", "p2sh-p2wpkh", "p2pkh", "p2tr"] as const;

export type ScriptType = (typeof SCRIPT_TYPES)[number];

export const walletSchema = sourceSchema.extend({
  kind: z.literal("wallet"),
  descriptor: z.string(),
  scriptType: z.enum(SCRIPT_TYPES),
  scan: walletScanSchema,
});

export type Wallet = z.infer<typeof walletSchema>;

export const addressSchema = z.object({
  id: z.string().min(1),
  walletId: z.string().min(1),
  chain: z.union([z.literal(0), z.literal(1)]),
  index: z.number().int().nonnegative(),
  address: z.string().min(1),
  derivationPath: z.string().min(1),
  used: z.boolean(),
});

export type Address = z.infer<typeof addressSchema>;

export const walletCoverageSchema = z.object({
  id: z.string().min(1),
  walletId: z.string().min(1),
  chain: z.union([z.literal(0), z.literal(1)]),
  coveredAt: z.number().int(),
});

export type WalletCoverage = z.infer<typeof walletCoverageSchema>;

export const utxoSchema = z.object({
  id: z.string().min(1),
  addressId: z.string().min(1),
  txid: z.string().min(1),
  vout: z.number().int().nonnegative(),
  valueSats: z.number().int().nonnegative(),
  blockHeight: z.number().int().nonnegative().nullable(),
  linkedEventId: z.string().nullable(),
});

export type Utxo = z.infer<typeof utxoSchema>;

export const DESCRIPTOR_PREFIXES = {
  xpub: { network: "mainnet", scriptType: "p2pkh" },
  ypub: { network: "mainnet", scriptType: "p2sh-p2wpkh" },
  zpub: { network: "mainnet", scriptType: "p2wpkh" },
  tpub: { network: "testnet", scriptType: "p2pkh" },
  upub: { network: "testnet", scriptType: "p2sh-p2wpkh" },
  vpub: { network: "testnet", scriptType: "p2wpkh" },
} as const;

export type DescriptorPrefix = keyof typeof DESCRIPTOR_PREFIXES;

export const ACCOUNT_TYPES = [
  "nativeSegwit",
  "nestedSegwit",
  "legacy",
  "taproot",
] as const;

export type AccountType = (typeof ACCOUNT_TYPES)[number];

export const SUPPORTED_ACCOUNT_TYPES = ACCOUNT_TYPES;

export type SupportedAccountType = AccountType;

export const ACCOUNT_TYPE_SCRIPT_TYPES: Record<
  SupportedAccountType,
  ScriptType
> = {
  nativeSegwit: "p2wpkh",
  nestedSegwit: "p2sh-p2wpkh",
  legacy: "p2pkh",
  taproot: "p2tr",
};

export const ACCOUNT_TYPE_ALLOWED_PREFIXES: Record<
  SupportedAccountType,
  readonly DescriptorPrefix[]
> = {
  nativeSegwit: ["zpub", "xpub"],
  nestedSegwit: ["ypub", "xpub"],
  legacy: ["xpub"],
  taproot: ["xpub"],
};

export type DescriptorValidationReason =
  | "malformed"
  | "checksumMismatch"
  | "wrongNetwork"
  | "notAccountLevel"
  | "prefixMismatch"
  | "unconfirmedPrefix";

export type DescriptorIntake = {
  accountType: AccountType;
  confirmedPrefix: boolean;
};

export type DescriptorValidation =
  | {
      valid: true;
      prefix: DescriptorPrefix;
      accountType: SupportedAccountType;
      scriptType: ScriptType;
    }
  | {
      valid: false;
      reason: DescriptorValidationReason;
      detectedPrefix: DescriptorPrefix | null;
    };

const CSV_IMPORT_ROW_REASONS = [
  "unrecognisedColumns",
  "missingAmount",
  "invalidDate",
  "invalidAmount",
  "missingTransactionId",
  "unrecognisedType",
  "unrecognisedAsset",
  "unrecognisedCurrency",
] as const;

const csvImportRowReasonSchema = z.enum(CSV_IMPORT_ROW_REASONS);

export type CsvImportRowReason = (typeof CSV_IMPORT_ROW_REASONS)[number];

export type CsvImportRowClass = "outOfScope" | "notRead";

export const CSV_IMPORT_ROW_CLASS_BY_REASON: Record<
  CsvImportRowReason,
  CsvImportRowClass
> = {
  unrecognisedColumns: "notRead",
  missingAmount: "notRead",
  invalidDate: "notRead",
  invalidAmount: "notRead",
  missingTransactionId: "notRead",
  unrecognisedType: "notRead",
  unrecognisedAsset: "outOfScope",
  unrecognisedCurrency: "notRead",
};

export const csvImportRowClass = (
  reason: CsvImportRowReason,
): CsvImportRowClass => CSV_IMPORT_ROW_CLASS_BY_REASON[reason];

export const csvImportUnrecognisedRowSchema = z.object({
  line: z.number().int(),
  raw: z.string(),
  reason: csvImportRowReasonSchema,
});

export type CsvImportUnrecognisedRow = z.infer<
  typeof csvImportUnrecognisedRowSchema
>;

export type CsvImportReport = {
  fileName: string;
  imported: number;
  updated: number;
  skipped: number;
  duplicated: number;
  unrecognisedRows: CsvImportUnrecognisedRow[];
};

export const STRIKE_CSV_TRANSACTION_TYPES = [
  "purchase",
  "deposit",
  "send",
  "receive",
  "credit",
] as const;

export type StrikeCsvTransactionType =
  (typeof STRIKE_CSV_TRANSACTION_TYPES)[number];

export const strikeCsvDepositSchema = z.object({
  transactionId: z.string().min(1),
  occurredAt: z.number().int(),
  settlementCurrency: z.string().min(1),
  amountMinor: z.number().int().nonnegative(),
});

export type StrikeCsvDeposit = z.infer<typeof strikeCsvDepositSchema>;

export type StrikeCsvParseResult = {
  settlementCurrency: string | null;
  events: LedgerEvent[];
  deposits: StrikeCsvDeposit[];
  report: CsvImportReport;
};

export type StatementCsvParseOptions = {
  fileName: string;
  sourceId: string;
  sourceLabel: string | null;
  now: number;
};

export type CoinbaseCsvParseResult = {
  settlementCurrency: string | null;
  events: LedgerEvent[];
  report: CsvImportReport;
};

export const SUPPORTED_CURRENCIES = ["USD", "EUR"] as const;

export type Currency = (typeof SUPPORTED_CURRENCIES)[number];

export const pricePointSchema = z.object({
  timestamp: z.number().int(),
  price: z.number(),
});

export type PricePoint = z.infer<typeof pricePointSchema>;

export const priceSeriesSchema = z.object({
  currency: z.enum(SUPPORTED_CURRENCIES),
  points: z.array(pricePointSchema),
});

export type PriceSeries = z.infer<typeof priceSeriesSchema>;

export const fxPointSchema = z.object({
  timestamp: z.number().int(),
  rate: z.number(),
});

export type FxPoint = z.infer<typeof fxPointSchema>;

export const fxSeriesSchema = z.object({
  baseCurrency: z.enum(SUPPORTED_CURRENCIES),
  quoteCurrency: z.enum(SUPPORTED_CURRENCIES),
  points: z.array(fxPointSchema),
});

export type FxSeries = z.infer<typeof fxSeriesSchema>;

export const portfolioValuePointSchema = z.object({
  timestamp: z.number().int(),
  valueMinor: z.number().int(),
});

export type PortfolioValuePoint = z.infer<typeof portfolioValuePointSchema>;

export const portfolioValueSeriesSchema = z.object({
  currency: z.enum(SUPPORTED_CURRENCIES),
  points: z.array(portfolioValuePointSchema),
});

export type PortfolioValueSeries = z.infer<typeof portfolioValueSeriesSchema>;

export const PORTFOLIO_BUCKET_KINDS = [
  ...SOURCE_KINDS,
  "unknownBasis",
  "unknownSource",
] as const;

export type PortfolioBucketKind = (typeof PORTFOLIO_BUCKET_KINDS)[number];

export const portfolioSourceBreakdownSchema = z
  .object({
    sourceId: z.string().nullable(),
    label: z.string().nullable(),
    kind: z.enum(PORTFOLIO_BUCKET_KINDS),
    currency: z.enum(SUPPORTED_CURRENCIES),
    sats: z.number().int(),
    valueMinor: z.number().int(),
    unknownBasisSats: z.number().int(),
    unknownBasisValueMinor: z.number().int(),
    unknownBasisOriginEventIds: z.array(z.string()),
    uncountedSats: z.number().int(),
    observedSats: z.number().int().nullable(),
    checkedAt: z.number().int().nullable(),
  })
  .refine((row) => (row.observedSats === null) === (row.checkedAt === null), {
    message: "observedSats and checkedAt are present together or both null",
  });

export type PortfolioSourceBreakdown = z.infer<
  typeof portfolioSourceBreakdownSchema
>;

export const PORTFOLIO_WARNING_KINDS = [
  "unknownBasis",
  "pendingOutflow",
  "pendingDoubleCount",
  "backupAge",
  "syncError",
  "underivedSpend",
  "walletUnlinkedOutput",
  "walletShortWalk",
  "estimatedBasisOutflow",
  "statementLag",
  "statementLagUnexplained",
  "statementLagStale",
  "statementLagUnreconciled",
] as const;

export type PortfolioWarningKind = (typeof PORTFOLIO_WARNING_KINDS)[number];

export const portfolioWarningSchema = z.object({
  id: z.string(),
  kind: z.enum(PORTFOLIO_WARNING_KINDS),
  sourceId: z.string().nullable(),
  label: z.string().nullable(),
  count: z.number().int().nullable(),
  sats: z.number().int().nullable(),
  checkedAt: z.number().int().nullable(),
});

export type PortfolioWarning = z.infer<typeof portfolioWarningSchema>;

export const portfolioSnapshotSchema = z.object({
  currency: z.enum(SUPPORTED_CURRENCIES),
  sats: z.number().int(),
  costBasisMinor: z.number().int(),
  points: z.array(portfolioValuePointSchema),
  breakdown: z.array(portfolioSourceBreakdownSchema),
  warnings: z.array(portfolioWarningSchema),
});

export type PortfolioSnapshot = z.infer<typeof portfolioSnapshotSchema>;

export type CursorPagination = {
  nextCursor: string | null;
  prevCursor: string | null;
  hasNextPage: boolean;
};

export type CursorPaginatedResponse<T> = {
  data: T[];
  pagination: CursorPagination;
};
