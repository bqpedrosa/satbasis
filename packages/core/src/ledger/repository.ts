import type {
  CursorPaginatedResponse,
  LedgerEvent,
  LedgerEventType,
  LedgerOrder,
  StrikeCsvDeposit,
} from "../contract";

export type LedgerEventQuery = {
  cursor?: string | null;
  limit?: number;
  direction?: "forward" | "backward";
  order?: LedgerOrder;
  type?: LedgerEventType;
};

export type LedgerRepository = {
  upsertEvents: (events: readonly LedgerEvent[]) => Promise<void>;
  listEvents: () => Promise<readonly LedgerEvent[]>;
  queryEvents: (
    query?: LedgerEventQuery,
  ) => Promise<CursorPaginatedResponse<LedgerEvent>>;
  clear: () => Promise<void>;
};

export type DepositRepository = {
  upsertDeposits: (deposits: readonly StrikeCsvDeposit[]) => Promise<void>;
  listDeposits: () => Promise<readonly StrikeCsvDeposit[]>;
};
