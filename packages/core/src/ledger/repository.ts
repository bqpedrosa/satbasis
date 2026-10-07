import type { LedgerEvent, StrikeCsvDeposit } from "../contract";

export type LedgerRepository = {
  upsertEvents: (events: readonly LedgerEvent[]) => Promise<void>;
  listEvents: () => Promise<readonly LedgerEvent[]>;
  clear: () => Promise<void>;
};

export type DepositRepository = {
  upsertDeposits: (deposits: readonly StrikeCsvDeposit[]) => Promise<void>;
  listDeposits: () => Promise<readonly StrikeCsvDeposit[]>;
};
