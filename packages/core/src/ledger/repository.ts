import type {
  LedgerEvent,
  LedgerEventType,
  LedgerOrder,
  StrikeCsvDeposit,
} from "../contract";
import type { DeletedEvent } from "./deletion";
import type { TransferGroup } from "./group";
import type { StatementRecord } from "./statement";

export type LedgerEventPageQuery = {
  basis?: "noRecordedBasis";
  from?: number;
  ids?: readonly string[];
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
  getEvent: (id: string) => Promise<LedgerEvent | undefined>;
  listEvents: () => Promise<readonly LedgerEvent[]>;
  deleteEvents: (ids: readonly string[], deletedAt: number) => Promise<void>;
  restoreEvent: (event: LedgerEvent) => Promise<void>;
  listDeletedEvents: () => Promise<readonly DeletedEvent[]>;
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
