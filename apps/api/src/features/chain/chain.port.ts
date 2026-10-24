import type { ChainConfig } from "./chain.config";
import { createEsploraChainPort } from "./chain.esplora-adapter";
import type {
  ChainOutspendResponse,
  ChainTransactionResponse,
  ChainUtxoResponse,
} from "./chain.schema";

export type ChainQueryFailure =
  | { reason: "refused"; status: number }
  | { reason: "rate-limited"; retryAfterMs: number }
  | { reason: "upstream-error"; status: number }
  | { reason: "timeout" }
  | { reason: "invalid-payload" };

export type ChainQueryResult<T> =
  | { ok: true; data: T }
  | { ok: false; failure: ChainQueryFailure };

export type ChainPort = {
  fetchUtxos: (
    address: string,
  ) => Promise<ChainQueryResult<ChainUtxoResponse[]>>;
  fetchTransactionCount: (address: string) => Promise<ChainQueryResult<number>>;
  fetchTipHeight: () => Promise<ChainQueryResult<number>>;
  fetchOutspend: (
    txid: string,
    vout: number,
  ) => Promise<ChainQueryResult<ChainOutspendResponse>>;
  fetchTransaction: (
    txid: string,
  ) => Promise<ChainQueryResult<ChainTransactionResponse>>;
};

export const createChainPort = (config: ChainConfig): ChainPort =>
  createEsploraChainPort(config);
