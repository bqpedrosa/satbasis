export type SyncMetadata = {
  id: string;
  createdAt: number;
  updatedAt: number;
};

export type LedgerEventType =
  | "acquisition"
  | "disposal"
  | "selfTransferOut"
  | "selfTransferIn"
  | "withdrawal"
  | "fee"
  | "unknownBasisAcquisition";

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
  counterparty: string | null;
  externalId: string | null;
  pairedEventId: string | null;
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
  scanComplete: boolean;
};

export type Wallet = Source & {
  kind: "wallet";
  descriptor: string;
  scriptType: "p2wpkh";
  chains: {
    external: ChainScan;
    internal: ChainScan;
  };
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
