import type {
  CursorPaginatedResponse,
  LedgerEvent,
  LedgerEventType,
  LedgerOrder,
  StrikeCsvDeposit,
} from "../contract";
import type { DeletedEvent } from "./deletion";
import type { TransferGroup } from "./group";
import type { StatementRecord } from "./statement";

export type LedgerEventQuery = {
  cursor?: string | null;
  limit?: number;
  direction?: "forward" | "backward";
  order?: LedgerOrder;
  type?: LedgerEventType;
};

export type LedgerEventPageQuery = {
  from?: number;
  order?: LedgerOrder;
  page?: number;
  pageSize?: number;
  sourceId?: string;
  to?: number;
  type?: LedgerEventType;
};

export type LedgerEventPageResult = {
  data: LedgerEvent[];
  total: number;
};

export type LedgerRepository = {
  upsertEvents: (events: readonly LedgerEvent[]) => Promise<void>;
  listEvents: () => Promise<readonly LedgerEvent[]>;
  deleteEvents: (ids: readonly string[], deletedAt: number) => Promise<void>;
  restoreEvent: (event: LedgerEvent) => Promise<void>;
  listDeletedEvents: () => Promise<readonly DeletedEvent[]>;
  queryEvents: (
    query?: LedgerEventQuery,
  ) => Promise<CursorPaginatedResponse<LedgerEvent>>;
  queryEventPage: (
    query?: LedgerEventPageQuery,
  ) => Promise<LedgerEventPageResult>;
  upsertGroups: (groups: readonly TransferGroup[]) => Promise<void>;
  listGroups: () => Promise<readonly TransferGroup[]>;
  deleteGroups: (ids: readonly string[]) => Promise<void>;
  clear: () => Promise<void>;
};

export type StatementRepository = {
  saveStatements: (records: readonly StatementRecord[]) => Promise<void>;
  listStatements: () => Promise<readonly StatementRecord[]>;
  listStatementsForSource: (
    sourceId: string,
  ) => Promise<readonly StatementRecord[]>;
  forgetStatementsForSource: (sourceId: string) => Promise<void>;
  clear: () => Promise<void>;
};

export type DepositRepository = {
  upsertDeposits: (deposits: readonly StrikeCsvDeposit[]) => Promise<void>;
  listDeposits: () => Promise<readonly StrikeCsvDeposit[]>;
};
