import type { ScanFailureCode } from "@zk-sats/core";

export type ChainObservedUtxo = {
  txid: string;
  vout: number;
  valueSats: number;
  blockHeight: number | null;
  blockTime: number | null;
};

export type ChainQueryPort = {
  transactionCount: (address: string) => Promise<number>;
  utxos: (address: string) => Promise<readonly ChainObservedUtxo[]>;
};

export const parseRetryAfterMs = (details: unknown): number | undefined => {
  if (typeof details !== "object" || details === null) {
    return undefined;
  }

  const value = (details as { retryAfterMs?: unknown }).retryAfterMs;

  return typeof value === "number" && Number.isFinite(value) && value >= 0
    ? value
    : undefined;
};

export class ChainQueryFailure extends Error {
  readonly code: ScanFailureCode;
  readonly retryAfterMs?: number;

  constructor(code: ScanFailureCode, retryAfterMs?: number) {
    super(code);
    this.name = "ChainQueryFailure";
    this.code = code;
    this.retryAfterMs = retryAfterMs;
  }
}

export const isChainQueryFailure = (
  error: unknown,
): error is ChainQueryFailure => error instanceof ChainQueryFailure;
