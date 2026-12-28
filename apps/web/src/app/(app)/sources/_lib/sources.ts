import type {
  Source,
  SourceKind,
  SourceStatus,
  WalletScan,
} from "@satbasis/core";

export const NEW_ACCOUNT_ID = "__new";

export const INTAKE_KINDS = [
  "strikeKey",
  "strikeCsv",
  "coinbaseCsv",
  "wallet",
] as const;

export type IntakeKind = (typeof INTAKE_KINDS)[number];

export const accountsOfKind = (
  sources: readonly Source[],
  kind: SourceKind,
): Source[] => sources.filter((source) => source.kind === kind);

export const resolveAccountSelection = (
  accounts: readonly Source[],
  chosen: string | null,
): { selectedId: string; account: Source | null } => {
  const account =
    chosen === null
      ? (accounts[0] ?? null)
      : (accounts.find((candidate) => candidate.id === chosen) ?? null);

  return { selectedId: account?.id ?? NEW_ACCOUNT_ID, account };
};

export const STATUS_VARIANTS: Record<
  SourceStatus,
  "secondary" | "outline" | "destructive"
> = {
  active: "secondary",
  syncing: "outline",
  error: "destructive",
  disconnected: "outline",
};

export const getScanProgress = (
  scan: WalletScan,
): { scanned: number; total: number; percent: number } => {
  const { external, internal } = scan.chains;
  const scanned = external.scannedAddresses + internal.scannedAddresses;
  const total = external.gapLimit + internal.gapLimit;

  return {
    scanned,
    total,
    percent: total === 0 ? 0 : Math.round((scanned / total) * 100),
  };
};

export const provesNoUsedAddresses = (scan: WalletScan): boolean =>
  scan.status === "complete" &&
  scan.chains.external.usedAddresses === 0 &&
  scan.chains.internal.usedAddresses === 0 &&
  scan.chains.external.boundaryState === "complete" &&
  scan.chains.internal.boundaryState === "complete";

const MS_PER_MINUTE = 60_000;
const MS_PER_HOUR = 3_600_000;
const MS_PER_DAY = 86_400_000;

export type AgeUnit = "minute" | "hour" | "day";

export const ageParts = (
  from: number,
  now: number,
): { unit: AgeUnit; count: number } => {
  const elapsed = Math.max(0, now - from);

  if (elapsed < MS_PER_HOUR) {
    return { unit: "minute", count: Math.round(elapsed / MS_PER_MINUTE) };
  }

  if (elapsed < MS_PER_DAY) {
    return { unit: "hour", count: Math.round(elapsed / MS_PER_HOUR) };
  }

  return { unit: "day", count: Math.round(elapsed / MS_PER_DAY) };
};
