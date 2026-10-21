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

export class ChainQueryFailure extends Error {
  readonly code: ScanFailureCode;

  constructor(code: ScanFailureCode) {
    super(code);
    this.name = "ChainQueryFailure";
    this.code = code;
  }
}

export const isChainQueryFailure = (
  error: unknown,
): error is ChainQueryFailure => error instanceof ChainQueryFailure;
