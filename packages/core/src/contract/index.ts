export type SyncMetadata = {
  id: string;
  createdAt: number;
  updatedAt: number;
};

export const LEDGER_EVENT_TYPES = [
  "acquisition",
  "disposal",
  "selfTransferOut",
  "selfTransferIn",
  "withdrawal",
  "fee",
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

export type LedgerEvent = SyncMetadata & {
  type: LedgerEventType;
  occurredAt: number;
  settlementCurrency: string;
  amountMinor: number;
  sats: number;
  feeSats: number | null;
  description: string | null;
  note: string | null;
  sourceId: string | null;
  sourceLabel: string | null;
  counterparty: string | null;
  externalId: string | null;
  txid: string | null;
  pairedEventId: string | null;
  classification: ReceiptClassification | null;
  basisProvenance: BasisProvenance;
};

export const SOURCE_KINDS = [
  "strike-api",
  "strike-csv",
  "wallet",
  "manual",
] as const;

export type SourceKind = (typeof SOURCE_KINDS)[number];

export type SourceStatus = "active" | "syncing" | "error" | "disconnected";

export type Source = SyncMetadata & {
  kind: SourceKind;
  label: string;
  status: SourceStatus;
  lastSyncedAt: number | null;
  lastError: string | null;
};

export type ChainScan = {
  gapLimit: number;
  scannedAddresses: number;
  usedAddresses: number;
  gapLimitReached: boolean;
  scanComplete: boolean;
};

export type WalletScanStatus = "scanning" | "complete" | "error";

export type WalletScan = {
  status: WalletScanStatus;
  utxoCount: number;
  chains: {
    external: ChainScan;
    internal: ChainScan;
  };
};

export type Wallet = Source & {
  kind: "wallet";
  descriptor: string;
  scriptType: "p2wpkh";
  scan: WalletScan;
};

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

export const SUPPORTED_ACCOUNT_TYPE = "nativeSegwit" satisfies AccountType;

export type DescriptorValidationReason =
  | "malformed"
  | "checksumMismatch"
  | "wrongNetwork"
  | "notAccountLevel"
  | "unsupportedAccountType"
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
      accountType: typeof SUPPORTED_ACCOUNT_TYPE;
      scriptType: "p2wpkh";
    }
  | {
      valid: false;
      reason: DescriptorValidationReason;
      detectedPrefix: DescriptorPrefix | null;
    };

export type CsvImportRowReason =
  | "unrecognisedColumns"
  | "missingAmount"
  | "invalidDate"
  | "invalidAmount"
  | "missingTransactionId"
  | "unrecognisedType";

export type CsvImportUnrecognisedRow = {
  line: number;
  raw: string;
  reason: CsvImportRowReason;
};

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
] as const;

export type StrikeCsvTransactionType =
  (typeof STRIKE_CSV_TRANSACTION_TYPES)[number];

export type StrikeCsvDeposit = {
  transactionId: string;
  occurredAt: number;
  settlementCurrency: string;
  amountMinor: number;
};

export type StrikeCsvParseResult = {
  settlementCurrency: string | null;
  events: LedgerEvent[];
  deposits: StrikeCsvDeposit[];
  report: CsvImportReport;
};

export const SUPPORTED_CURRENCIES = ["USD", "EUR"] as const;

export type Currency = (typeof SUPPORTED_CURRENCIES)[number];

export type PricePoint = {
  timestamp: number;
  price: number;
};

export type PriceSeries = {
  currency: Currency;
  points: PricePoint[];
};

export type PortfolioValuePoint = {
  timestamp: number;
  valueMinor: number;
};

export type PortfolioValueSeries = {
  currency: Currency;
  points: PortfolioValuePoint[];
};

export const PORTFOLIO_BUCKET_KINDS = [...SOURCE_KINDS, "unknown"] as const;

export type PortfolioBucketKind = (typeof PORTFOLIO_BUCKET_KINDS)[number];

export type PortfolioSourceBreakdown = {
  sourceId: string | null;
  label: string | null;
  kind: PortfolioBucketKind;
  sats: number;
  valueMinor: number;
};

export const PORTFOLIO_WARNING_KINDS = [
  "unknownBasis",
  "backupAge",
  "syncError",
] as const;

export type PortfolioWarningKind = (typeof PORTFOLIO_WARNING_KINDS)[number];

export type PortfolioWarning = {
  id: string;
  kind: PortfolioWarningKind;
  sourceId: string | null;
  label: string | null;
  count: number | null;
};

export type PortfolioSnapshot = {
  currency: Currency;
  sats: number;
  costBasisMinor: number;
  points: PortfolioValuePoint[];
  breakdown: PortfolioSourceBreakdown[];
  warnings: PortfolioWarning[];
};

export type CursorPagination = {
  nextCursor: string | null;
  prevCursor: string | null;
  hasNextPage: boolean;
};

export type CursorPaginatedResponse<T> = {
  data: T[];
  pagination: CursorPagination;
};
