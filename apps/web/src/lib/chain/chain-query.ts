import type { ScanFailureCode } from "@satbasis/core";

export type ChainObservedUtxo = {
  txid: string;
  vout: number;
  valueSats: number;
  blockHeight: number | null;
  blockTime: number | null;
};

export type ChainObservedOutspend =
  | { spent: false }
  | {
      spent: true;
      txid: string;
      vin: number;
      blockHeight: number | null;
      blockTime: number | null;
    };

type ChainObservedTransaction = {
  feeSats: number;
};

export type ChainHistoryOutpoint =
  | { txid: string; vout: number }
  | { txid: null; vout: null };

type ChainHistoryOutput = {
  n: number;
  valueSats: number;
  address: string | null;
};

export type ChainHistoryTransaction = {
  txid: string;
  blockHeight: number | null;
  blockTime: number | null;
  vin: readonly ChainHistoryOutpoint[];
  vout: readonly ChainHistoryOutput[];
};

export type ChainHistoryPage = {
  transactions: readonly ChainHistoryTransaction[];
  nextCursor: string | null;
  hasNextPage: boolean;
};

export type ChainQueryPort = {
  history: (address: string, cursor?: string) => Promise<ChainHistoryPage>;
  utxos: (address: string) => Promise<readonly ChainObservedUtxo[]>;
  outspend: (txid: string, vout: number) => Promise<ChainObservedOutspend>;
  transaction: (txid: string) => Promise<ChainObservedTransaction>;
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
