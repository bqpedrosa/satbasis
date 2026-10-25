import type {
  LedgerEvent,
  StrikeCsvDeposit,
  TransferGroup,
} from "@zk-sats/core";
import { db, type StoredSource, type StoredStrikeKey } from "./client";

export type ReplaceStoresInput = {
  events: readonly LedgerEvent[];
  deposits: readonly StrikeCsvDeposit[];
  sources: readonly StoredSource[];
  strikeKeys: readonly StoredStrikeKey[];
  groups: readonly TransferGroup[];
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
      db["transfer-groups"],
    ],
    async () => {
      await db.events.clear();
      await db.deposits.clear();
      await db.sources.clear();
      await db["strike-keys"].clear();
      await db.addresses.clear();
      await db.utxos.clear();
      await db["transfer-groups"].clear();
      await db.events.bulkPut([...input.events]);
      await db.deposits.bulkPut([...input.deposits]);
      await db.sources.bulkPut([...input.sources]);
      await db["strike-keys"].bulkPut([...input.strikeKeys]);
      await db["transfer-groups"].bulkPut([...input.groups]);
    },
  );
};
