import type {
  DepositRepository,
  LedgerRepository,
  SourceRepository,
  StatementRepository,
  StrikeKeyRepository,
} from "@satbasis/core";
import { getPreferences, type Preferences } from "@/lib";
import {
  depositRepository,
  ledgerRepository,
  sourceRepository,
  statementRepository,
  strikeKeyRepository,
} from "@/lib/db";
import {
  type BackupPayload,
  type BackupStrikeKey,
  backupPayloadSchema,
} from "./payload";

export type BackupDeps = {
  ledger: LedgerRepository;
  deposits: DepositRepository;
  sources: SourceRepository;
  strikeKeys: StrikeKeyRepository;
  statements: StatementRepository;
  getPreferences: () => Preferences;
};

const resolveDeps = (overrides: Partial<BackupDeps>): BackupDeps => ({
  ledger: ledgerRepository,
  deposits: depositRepository,
  sources: sourceRepository,
  strikeKeys: strikeKeyRepository,
  statements: statementRepository,
  getPreferences,
  ...overrides,
});

export const readBackupPayload = async (
  overrides: Partial<BackupDeps> = {},
): Promise<BackupPayload> => {
  const deps = resolveDeps(overrides);
  const [
    events,
    deposits,
    sources,
    descriptors,
    groups,
    deletedEvents,
    statements,
  ] = await Promise.all([
    deps.ledger.listEvents(),
    deps.deposits.listDeposits(),
    deps.sources.listSources(),
    deps.sources.listWalletDescriptors(),
    deps.ledger.listGroups(),
    deps.ledger.listDeletedEvents(),
    deps.statements.listStatements(),
  ]);
  const descriptorBySourceId = new Map(
    descriptors.map((record) => [record.sourceId, record]),
  );
  const backupSources = sources.map((source) => {
    const record = descriptorBySourceId.get(source.id);

    return record === undefined
      ? source
      : {
          ...source,
          descriptor: record.descriptor,
          scriptType: record.scriptType ?? "p2wpkh",
        };
  });
  const keySourceIds = await deps.strikeKeys.listStrikeKeySourceIds();
  const keyedSourceIds = new Set(keySourceIds);
  const keys = await Promise.all(
    sources
      .filter((source) => keyedSourceIds.has(source.id))
      .map(async (source): Promise<BackupStrikeKey | null> => {
        const key = await deps.strikeKeys.readStrikeKey(source.id);

        return key === null ? null : { sourceId: source.id, key };
      }),
  );
  const strikeKeys = keys.filter((key): key is BackupStrikeKey => key !== null);

  return backupPayloadSchema.parse({
    events,
    deposits,
    sources: backupSources,
    strikeKeys,
    groups,
    deletedEvents,
    statements,
    preferences: deps.getPreferences(),
  });
};
