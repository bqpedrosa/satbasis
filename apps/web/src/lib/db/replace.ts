import type {
  DeletedEvent,
  LedgerEvent,
  StatementRecord,
  StrikeCsvDeposit,
  TransferGroup,
} from "@satbasis/core";
import { db, type StoredSource, type StoredStrikeKey } from "./client";

export type ReplaceStoresInput = {
  events: readonly LedgerEvent[];
  deposits: readonly StrikeCsvDeposit[];
  sources: readonly StoredSource[];
  strikeKeys: readonly StoredStrikeKey[];
  groups: readonly TransferGroup[];
  deletedEvents: readonly DeletedEvent[];
  statements: readonly StatementRecord[];
};

export const replaceStores = async (
  input: ReplaceStoresInput,
): Promise<void> => {
  await db.transaction(
    "rw",
    [
      db.events,
      db.deposits,
      db.sources,
      db["strike-keys"],
      db.addresses,
      db.utxos,
      db.coverage,
      db["transfer-groups"],
      db["deleted-events"],
      db.statements,
      db.reconciliations,
    ],
    async () => {
      await db.events.clear();
      await db.deposits.clear();
      await db.sources.clear();
      await db["strike-keys"].clear();
      await db.addresses.clear();
      await db.utxos.clear();
      await db.coverage.clear();
      await db["transfer-groups"].clear();
      await db["deleted-events"].clear();
      await db.statements.clear();
      await db.reconciliations.clear();
      await db.events.bulkPut([...input.events]);
      await db.deposits.bulkPut([...input.deposits]);
      await db.sources.bulkPut([...input.sources]);
      await db["strike-keys"].bulkPut([...input.strikeKeys]);
      await db["transfer-groups"].bulkPut([...input.groups]);
      await db["deleted-events"].bulkPut([...input.deletedEvents]);
      await db.statements.bulkPut([...input.statements]);
    },
  );
};
