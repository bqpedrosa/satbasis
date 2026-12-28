import type {
  Address,
  ChainStateUtxo,
  DeletedEvent,
  LedgerEvent,
  ReconciliationRecord,
  Source,
  StatementRecord,
  StrikeCsvDeposit,
  TransferGroup,
  WalletCoverage,
} from "@satbasis/core";
import { vi } from "vitest";
import { clearRawDatabase, type openRawDatabase } from "@/lib/db";
import { makeReconciliationRecord } from "./reconciliation-fixtures";
import { makeAddress, makeUtxo } from "./wallet-fixtures";

export {
  ALL_STORE_NAMES,
  clearRawDatabase,
  openRawDatabase,
  snapshotDatabase,
} from "@/lib/db";

export type DemoRepositories = typeof import("@/lib/db");

export const openDemoGraph = async (): Promise<DemoRepositories> => {
  vi.stubEnv("NEXT_PUBLIC_API_MOCKING", "enabled");
  vi.resetModules();

  return import("@/lib/db");
};

type RawDatabase = Awaited<ReturnType<typeof openRawDatabase>>;

export type DemoStoreChainSeed = {
  token: string;
  valueSats: number;
  blockHeight?: number;
  timestamp: number;
  price: number;
  rate: number;
  coveredAt: number;
};

export type DemoStoreSeedSpec = {
  events: LedgerEvent[];
  deposit: StrikeCsvDeposit;
  wallet: Source;
  strike: Source;
  descriptor?: string;
  group: TransferGroup;
  deletedEvents: DeletedEvent[];
  statement: StatementRecord;
  strikeKey: string;
  chain?: DemoStoreChainSeed;
};

export type SeededDemoStoreRows = {
  events: LedgerEvent[];
  deposit: StrikeCsvDeposit;
  wallet: Source;
  storedWallet: Source & { descriptor?: string };
  strike: Source;
  group: TransferGroup;
  deletedEvents: DeletedEvent[];
  statement: StatementRecord;
  strikeKey: { sourceId: string; key: string };
  address?: Address;
  utxo?: ChainStateUtxo;
  coverage?: WalletCoverage;
  reconciliation?: ReconciliationRecord;
  prices?: {
    currency: "USD";
    points: { timestamp: number; price: number }[];
    fetchedAt: number;
    spotTimestamp: number;
  }[];
  fxSeries?: {
    baseCurrency: "EUR";
    quoteCurrency: "USD";
    points: { timestamp: number; rate: number }[];
    fetchedAt: number;
  }[];
};

export const seedRawStore = async (
  database: RawDatabase,
  spec: DemoStoreSeedSpec,
): Promise<SeededDemoStoreRows> => {
  const storedWallet =
    spec.descriptor === undefined
      ? spec.wallet
      : { ...spec.wallet, descriptor: spec.descriptor };
  const strikeKey = { sourceId: spec.strike.id, key: spec.strikeKey };
  const address =
    spec.chain === undefined
      ? undefined
      : makeAddress(spec.wallet.id, {
          id: `addr_${spec.chain.token}`,
          address: `bc1q${spec.chain.token}`,
        });
  const utxo =
    spec.chain === undefined
      ? undefined
      : makeUtxo(spec.wallet.id, `tx_${spec.chain.token}`, 0, {
          id: `utxo_${spec.chain.token}`,
          addressId: `addr_${spec.chain.token}`,
          valueSats: spec.chain.valueSats,
          ...(spec.chain.blockHeight === undefined
            ? {}
            : { blockHeight: spec.chain.blockHeight }),
        });
  const coverage: WalletCoverage | undefined =
    spec.chain === undefined
      ? undefined
      : {
          id: `${spec.wallet.id}:0`,
          walletId: spec.wallet.id,
          chain: 0,
          coveredAt: spec.chain.coveredAt,
        };
  const reconciliation =
    spec.chain === undefined
      ? undefined
      : makeReconciliationRecord({ sourceId: spec.strike.id });
  const prices =
    spec.chain === undefined
      ? undefined
      : [
          {
            currency: "USD" as const,
            points: [
              { timestamp: spec.chain.timestamp, price: spec.chain.price },
            ],
            fetchedAt: spec.chain.timestamp,
            spotTimestamp: spec.chain.timestamp,
          },
        ];
  const fxSeries =
    spec.chain === undefined
      ? undefined
      : [
          {
            baseCurrency: "EUR" as const,
            quoteCurrency: "USD" as const,
            points: [
              { timestamp: spec.chain.timestamp, rate: spec.chain.rate },
            ],
            fetchedAt: spec.chain.timestamp,
          },
        ];

  await database.table("events").bulkPut(spec.events);
  await database.table("deposits").bulkPut([spec.deposit]);
  await database.table("sources").bulkPut([storedWallet, spec.strike]);
  await database.table("strike-keys").bulkPut([strikeKey]);
  await database.table("transfer-groups").bulkPut([spec.group]);
  await database.table("deleted-events").bulkPut(spec.deletedEvents);
  await database.table("statements").bulkPut([spec.statement]);
  if (address !== undefined) {
    await database.table("addresses").bulkPut([address]);
  }
  if (utxo !== undefined) {
    await database.table("utxos").bulkPut([utxo]);
  }
  if (coverage !== undefined) {
    await database.table("coverage").bulkPut([coverage]);
  }
  if (reconciliation !== undefined) {
    await database.table("reconciliations").bulkPut([reconciliation]);
  }
  if (prices !== undefined) {
    await database.table("prices").bulkPut(prices);
  }
  if (fxSeries !== undefined) {
    await database.table("fx-series").bulkPut(fxSeries);
  }

  return {
    events: spec.events,
    deposit: spec.deposit,
    wallet: spec.wallet,
    storedWallet,
    strike: spec.strike,
    group: spec.group,
    deletedEvents: spec.deletedEvents,
    statement: spec.statement,
    strikeKey,
    address,
    utxo,
    coverage,
    reconciliation,
    prices,
    fxSeries,
  };
};

export const seedDemoAndRealStores = async (
  demo: RawDatabase,
  raw: RawDatabase,
  demoSpec: DemoStoreSeedSpec,
  realSpec: DemoStoreSeedSpec,
): Promise<{ demo: SeededDemoStoreRows; real: SeededDemoStoreRows }> => ({
  demo: await seedRawStore(demo, demoSpec),
  real: await seedRawStore(raw, realSpec),
});

export const closeDemoStores = async (
  databases: readonly Awaited<ReturnType<typeof openRawDatabase>>[],
): Promise<void> => {
  for (const database of databases) {
    await clearRawDatabase(database);
    database.close();
  }
  vi.unstubAllEnvs();
  vi.resetModules();
};
