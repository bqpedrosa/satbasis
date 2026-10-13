import "client-only";
import type { LedgerEvent, StrikeCsvDeposit } from "@zk-sats/core";
import Dexie, { type Table } from "dexie";

export type { Collection } from "dexie";

const DATABASE_NAME = "zk-sats";
const SCHEMA_VERSION = 1;

export const OCCURRED_AT_ID_INDEX = "[occurredAt+id]";
export const TYPE_OCCURRED_AT_ID_INDEX = "[type+occurredAt+id]";

const EVENTS_STORE = `id, ${OCCURRED_AT_ID_INDEX}, ${TYPE_OCCURRED_AT_ID_INDEX}, txid`;

export class LedgerDatabase extends Dexie {
  declare events: Table<LedgerEvent, string>;
  declare deposits: Table<StrikeCsvDeposit, string>;

  constructor() {
    super(DATABASE_NAME);

    this.version(SCHEMA_VERSION).stores({
      events: EVENTS_STORE,
      deposits: "transactionId",
    });
  }
}

export const db = new LedgerDatabase();
