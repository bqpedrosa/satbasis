import "client-only";
import type { LedgerEvent, Source, StrikeCsvDeposit } from "@zk-sats/core";
import Dexie, { type Table } from "dexie";
import type { StoredSourceKind } from "./source-kind";

export type { Collection } from "dexie";

export const DATABASE_NAME = "zk-sats";

const SCHEMA_VERSION_WITH_STRIKE_KEYS = 3;
const SCHEMA_VERSION_WITH_SOURCES = 2;
const SCHEMA_VERSION_WITHOUT_SOURCES = 1;

export const OCCURRED_AT_ID_INDEX = "[occurredAt+id]";
export const TYPE_OCCURRED_AT_ID_INDEX = "[type+occurredAt+id]";

export const EVENTS_STORE = `id, ${OCCURRED_AT_ID_INDEX}, ${TYPE_OCCURRED_AT_ID_INDEX}, txid`;
export const DEPOSITS_STORE = "transactionId";
export const SOURCES_STORE = "id";
export const STRIKE_KEYS_STORE = "sourceId";

export type StoredSource = Omit<Source, "kind"> & {
  kind: StoredSourceKind;
  descriptor?: string;
};
export type StoredStrikeKey = { sourceId: string; key: string };

export class LedgerDatabase extends Dexie {
  declare events: Table<LedgerEvent, string>;
  declare deposits: Table<StrikeCsvDeposit, string>;
  declare sources: Table<StoredSource, string>;
  declare "strike-keys": Table<StoredStrikeKey, string>;

  constructor() {
    super(DATABASE_NAME);

    this.version(SCHEMA_VERSION_WITHOUT_SOURCES).stores({
      events: EVENTS_STORE,
      deposits: DEPOSITS_STORE,
    });
    this.version(SCHEMA_VERSION_WITH_SOURCES).stores({
      events: EVENTS_STORE,
      deposits: DEPOSITS_STORE,
      sources: SOURCES_STORE,
    });
    this.version(SCHEMA_VERSION_WITH_STRIKE_KEYS).stores({
      events: EVENTS_STORE,
      deposits: DEPOSITS_STORE,
      sources: SOURCES_STORE,
      "strike-keys": STRIKE_KEYS_STORE,
    });
  }
}

export const db = new LedgerDatabase();
