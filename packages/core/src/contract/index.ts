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

export type SourceKind = "strike-api" | "strike-csv" | "wallet" | "manual";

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

export type CursorPagination = {
  nextCursor: string | null;
  prevCursor: string | null;
  hasNextPage: boolean;
};

export type CursorPaginatedResponse<T> = {
  data: T[];
  pagination: CursorPagination;
};
