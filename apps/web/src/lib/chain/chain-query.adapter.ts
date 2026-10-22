import type { ChainUtxoResponse } from "@zk-sats/api";
import { isChainRelayFailureCode } from "@zk-sats/core";
import { ApiError, apiClient, unwrapApi } from "../api-client";
import {
  type ChainObservedUtxo,
  ChainQueryFailure,
  type ChainQueryPort,
  parseRetryAfterMs,
} from "./chain-query";

const MS_PER_SECOND = 1000;

const RELAY_UNREACHABLE = "CHAIN_RELAY_UNREACHABLE";
const QUERY_FAILED = "CHAIN_QUERY_FAILED";
const INVALID_PAYLOAD = "CHAIN_UPSTREAM_INVALID_PAYLOAD";

const toChainQueryFailure = (error: unknown): ChainQueryFailure => {
  if (error instanceof ChainQueryFailure) {
    return error;
  }

  if (error instanceof ApiError) {
    return new ChainQueryFailure(
      isChainRelayFailureCode(error.code) ? error.code : QUERY_FAILED,
      parseRetryAfterMs(error.details),
    );
  }

  return new ChainQueryFailure(RELAY_UNREACHABLE);
};

const toBlock = (
  status: ChainUtxoResponse["status"],
): { blockHeight: number | null; blockTime: number | null } => {
  const height = status.block_height;
  const time = status.block_time;

  if (height === null && time === null) {
    return { blockHeight: null, blockTime: null };
  }

  if (height === null || time === null) {
    throw new ChainQueryFailure(INVALID_PAYLOAD);
  }

  return { blockHeight: height, blockTime: time * MS_PER_SECOND };
};

const toObservedUtxo = (utxo: ChainUtxoResponse): ChainObservedUtxo => ({
  txid: utxo.txid,
  vout: utxo.vout,
  valueSats: utxo.value,
  ...toBlock(utxo.status),
});

export const createChainQueryPort = (): ChainQueryPort => ({
  transactionCount: async (address) => {
    try {
      const answer = await unwrapApi(
        apiClient.api.v1.chain.history.$get({ query: { address } }),
      );

      return answer.transactionCount;
    } catch (error) {
      throw toChainQueryFailure(error);
    }
  },
  utxos: async (address) => {
    try {
      const answer = await unwrapApi(
        apiClient.api.v1.chain.utxos.$get({ query: { address } }),
      );

      return answer.map(toObservedUtxo);
    } catch (error) {
      throw toChainQueryFailure(error);
    }
  },
});
