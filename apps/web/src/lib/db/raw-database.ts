import Dexie from "dexie";
import {
  ADDRESSES_STORE,
  COVERAGE_STORE,
  DELETED_EVENTS_STORE,
  DEPOSITS_STORE,
  EVENTS_STORE_WITH_SOURCE_INDEX,
  FX_SERIES_STORE,
  PRICES_STORE,
  RECONCILIATIONS_STORE,
  SCHEMA_VERSION_WITH_SOURCE_INDEX,
  SOURCES_STORE,
  STATEMENTS_STORE,
  STRIKE_KEYS_STORE,
  TRANSFER_GROUPS_STORE,
  UTXOS_STORE,
} from "./client";

export const ALL_STORE_NAMES = [
  "events",
  "deposits",
  "sources",
  "strike-keys",
  "addresses",
  "utxos",
  "transfer-groups",
  "deleted-events",
  "statements",
  "prices",
  "coverage",
  "reconciliations",
  "fx-series",
] as const;

export const openRawDatabase = async (databaseName: string): Promise<Dexie> => {
  const database = new Dexie(databaseName);

  database.version(SCHEMA_VERSION_WITH_SOURCE_INDEX).stores({
    events: EVENTS_STORE_WITH_SOURCE_INDEX,
    deposits: DEPOSITS_STORE,
    sources: SOURCES_STORE,
    "strike-keys": STRIKE_KEYS_STORE,
    addresses: ADDRESSES_STORE,
    utxos: UTXOS_STORE,
    "transfer-groups": TRANSFER_GROUPS_STORE,
    "deleted-events": DELETED_EVENTS_STORE,
    statements: STATEMENTS_STORE,
    prices: PRICES_STORE,
    coverage: COVERAGE_STORE,
    reconciliations: RECONCILIATIONS_STORE,
    "fx-series": FX_SERIES_STORE,
  });
  await database.open();

  return database;
};

export const clearRawDatabase = async (database: Dexie): Promise<void> => {
  for (const store of ALL_STORE_NAMES) {
    await database.table(store).clear();
  }
};

export const snapshotDatabase = async (
  database: Dexie,
): Promise<Record<string, unknown[]>> => {
  const snapshot: Record<string, unknown[]> = {};

  for (const store of ALL_STORE_NAMES) {
    const rows = (await database.table(store).toArray()) as unknown[];

    snapshot[store] = [...rows].sort((left, right) =>
      JSON.stringify(left).localeCompare(JSON.stringify(right)),
    );
  }

  return snapshot;
};
