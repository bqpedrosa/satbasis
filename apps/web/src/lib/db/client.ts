import "client-only";
import type {
  Address,
  ChainStateUtxo,
  Currency,
  DeletedEvent,
  FxPoint,
  LedgerEvent,
  PricePoint,
  ReconciliationRecord,
  ScriptType,
  Source,
  StatementKey,
  StatementRecord,
  StrikeCsvDeposit,
  TransferGroup,
  WalletCoverage,
} from "@satbasis/core";
import Dexie, { type Table } from "dexie";
import { env } from "../env";
import { DATABASE_NAME, DEMO_DATABASE_NAME } from "./database-names";
import type { StoredSourceKind } from "./source-kind";
import { spendFigureUpdates } from "./spend-figure-upgrade";

export type { Collection } from "dexie";

export { DATABASE_NAME, DEMO_DATABASE_NAME } from "./database-names";

export const SCHEMA_VERSION_WITH_SOURCE_INDEX = 13;
const SCHEMA_VERSION_WITH_FX_SERIES = 12;
const SCHEMA_VERSION_WITH_RECONCILIATIONS = 11;
const SCHEMA_VERSION_WITH_COVERAGE = 10;
const SCHEMA_VERSION_WITH_PRICES = 9;
const SCHEMA_VERSION_WITH_STATEMENTS = 8;
const SCHEMA_VERSION_WITH_DELETED_EVENTS = 7;
const SCHEMA_VERSION_WITH_THE_SPEND_FIGURE = 6;
const SCHEMA_VERSION_WITH_TRANSFER_GROUPS = 5;
const SCHEMA_VERSION_WITH_CHAIN_STATE = 4;
const SCHEMA_VERSION_WITH_STRIKE_KEYS = 3;
const SCHEMA_VERSION_WITH_SOURCES = 2;
const SCHEMA_VERSION_WITHOUT_SOURCES = 1;

export const OCCURRED_AT_ID_INDEX = "[occurredAt+id]";
export const TYPE_OCCURRED_AT_ID_INDEX = "[type+occurredAt+id]";
export const SOURCE_OCCURRED_AT_ID_INDEX = "[sourceId+occurredAt+id]";

export const EVENTS_STORE = `id, ${OCCURRED_AT_ID_INDEX}, ${TYPE_OCCURRED_AT_ID_INDEX}, txid`;
export const EVENTS_STORE_WITH_SOURCE_INDEX = `id, ${SOURCE_OCCURRED_AT_ID_INDEX}, ${OCCURRED_AT_ID_INDEX}, ${TYPE_OCCURRED_AT_ID_INDEX}, txid`;
export const DEPOSITS_STORE = "transactionId";
export const SOURCES_STORE = "id";
export const STRIKE_KEYS_STORE = "sourceId";
export const ADDRESSES_STORE = "id, walletId, address";
export const UTXOS_STORE = "id, walletId, addressId, linkedEventId";
export const TRANSFER_GROUPS_STORE = "id";
export const DELETED_EVENTS_STORE = "id";
export const STATEMENTS_STORE = "[sourceId+fileName]";
export const PRICES_STORE = "currency";
export const COVERAGE_STORE = "id, walletId";
export const RECONCILIATIONS_STORE = "sourceId";
export const FX_SERIES_STORE = "[baseCurrency+quoteCurrency]";

const STORES_SINCE_VERSION_7 = {
  events: EVENTS_STORE,
  deposits: DEPOSITS_STORE,
  sources: SOURCES_STORE,
  "strike-keys": STRIKE_KEYS_STORE,
  addresses: ADDRESSES_STORE,
  utxos: UTXOS_STORE,
  "transfer-groups": TRANSFER_GROUPS_STORE,
  "deleted-events": DELETED_EVENTS_STORE,
} as const;

export type StoredSource = Omit<Source, "kind"> & {
  kind: StoredSourceKind;
  descriptor?: string;
  scriptType?: ScriptType;
};
export type StoredStrikeKey = { sourceId: string; key: string };
export type StoredFxSeries = {
  baseCurrency: Currency;
  quoteCurrency: Currency;
  points: FxPoint[];
  fetchedAt: number;
};
export type StoredPriceSeries = {
  currency: Currency;
  points: PricePoint[];
  fetchedAt: number;
  spotTimestamp: number | null;
};

class LedgerDatabase extends Dexie {
  declare events: Table<LedgerEvent, string>;
  declare deposits: Table<StrikeCsvDeposit, string>;
  declare sources: Table<StoredSource, string>;
  declare "strike-keys": Table<StoredStrikeKey, string>;
  declare addresses: Table<Address, string>;
  declare utxos: Table<ChainStateUtxo, string>;
  declare "transfer-groups": Table<TransferGroup, string>;
  declare "deleted-events": Table<DeletedEvent, string>;
  declare statements: Table<StatementRecord, StatementKey>;
  declare prices: Table<StoredPriceSeries, string>;
  declare coverage: Table<WalletCoverage, string>;
  declare reconciliations: Table<ReconciliationRecord, string>;
  declare "fx-series": Table<StoredFxSeries, [Currency, Currency]>;

  constructor(databaseName: string = DATABASE_NAME) {
    super(databaseName);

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
    this.version(SCHEMA_VERSION_WITH_CHAIN_STATE).stores({
      events: EVENTS_STORE,
      deposits: DEPOSITS_STORE,
      sources: SOURCES_STORE,
      "strike-keys": STRIKE_KEYS_STORE,
      addresses: ADDRESSES_STORE,
      utxos: UTXOS_STORE,
    });
    this.version(SCHEMA_VERSION_WITH_TRANSFER_GROUPS).stores({
      events: EVENTS_STORE,
      deposits: DEPOSITS_STORE,
      sources: SOURCES_STORE,
      "strike-keys": STRIKE_KEYS_STORE,
      addresses: ADDRESSES_STORE,
      utxos: UTXOS_STORE,
      "transfer-groups": TRANSFER_GROUPS_STORE,
    });
    this.version(SCHEMA_VERSION_WITH_THE_SPEND_FIGURE)
      .stores({
        events: EVENTS_STORE,
        deposits: DEPOSITS_STORE,
        sources: SOURCES_STORE,
        "strike-keys": STRIKE_KEYS_STORE,
        addresses: ADDRESSES_STORE,
        utxos: UTXOS_STORE,
        "transfer-groups": TRANSFER_GROUPS_STORE,
      })
      .upgrade(async (transaction) => {
        const events = (await transaction
          .table("events")
          .toArray()) as LedgerEvent[];
        const utxos = (await transaction
          .table("utxos")
          .toArray()) as ChainStateUtxo[];

        for (const update of spendFigureUpdates(events, utxos)) {
          await transaction
            .table("events")
            .update(update.id, { sats: update.sats });
        }
      });
    this.version(SCHEMA_VERSION_WITH_DELETED_EVENTS).stores({
      ...STORES_SINCE_VERSION_7,
    });
    this.version(SCHEMA_VERSION_WITH_STATEMENTS).stores({
      ...STORES_SINCE_VERSION_7,
      statements: STATEMENTS_STORE,
    });
    this.version(SCHEMA_VERSION_WITH_PRICES).stores({
      ...STORES_SINCE_VERSION_7,
      statements: STATEMENTS_STORE,
      prices: PRICES_STORE,
    });
    this.version(SCHEMA_VERSION_WITH_COVERAGE).stores({
      ...STORES_SINCE_VERSION_7,
      statements: STATEMENTS_STORE,
      prices: PRICES_STORE,
      coverage: COVERAGE_STORE,
    });
    this.version(SCHEMA_VERSION_WITH_RECONCILIATIONS).stores({
      ...STORES_SINCE_VERSION_7,
      statements: STATEMENTS_STORE,
      prices: PRICES_STORE,
      coverage: COVERAGE_STORE,
      reconciliations: RECONCILIATIONS_STORE,
    });
    this.version(SCHEMA_VERSION_WITH_FX_SERIES).stores({
      ...STORES_SINCE_VERSION_7,
      statements: STATEMENTS_STORE,
      prices: PRICES_STORE,
      coverage: COVERAGE_STORE,
      reconciliations: RECONCILIATIONS_STORE,
      "fx-series": FX_SERIES_STORE,
    });
    this.version(SCHEMA_VERSION_WITH_SOURCE_INDEX).stores({
      ...STORES_SINCE_VERSION_7,
      events: EVENTS_STORE_WITH_SOURCE_INDEX,
      statements: STATEMENTS_STORE,
      prices: PRICES_STORE,
      coverage: COVERAGE_STORE,
      reconciliations: RECONCILIATIONS_STORE,
      "fx-series": FX_SERIES_STORE,
    });
  }
}

export const db = new LedgerDatabase(
  env.NEXT_PUBLIC_API_MOCKING === "enabled"
    ? DEMO_DATABASE_NAME
    : DATABASE_NAME,
);
