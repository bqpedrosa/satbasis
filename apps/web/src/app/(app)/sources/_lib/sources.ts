import type { SourceStatus, WalletScan } from "@zk-sats/core";

export const INTAKE_KINDS = ["strike-api", "strike-csv", "wallet"] as const;

export type IntakeKind = (typeof INTAKE_KINDS)[number];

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

export const hasNoUsedAddresses = (scan: WalletScan): boolean =>
  scan.status === "complete" &&
  scan.chains.external.usedAddresses === 0 &&
  scan.chains.internal.usedAddresses === 0;
