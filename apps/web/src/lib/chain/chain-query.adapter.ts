import type {
  ChainHistoryResponse,
  ChainOutspendResponse,
  ChainUtxoResponse,
} from "@zk-sats/api";
import { isChainRelayFailureCode } from "@zk-sats/core";
import { ApiError, apiClient, unwrapApi } from "../api-client";
import {
  type ChainHistoryOutpoint,
  type ChainHistoryTransaction,
  type ChainObservedOutspend,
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

const toBlock = (status: {
  block_height: number | null;
  block_time: number | null;
}): { blockHeight: number | null; blockTime: number | null } => {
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

const toObservedOutspend = (
  outspend: ChainOutspendResponse,
): ChainObservedOutspend => {
  if (!outspend.spent) {
    return { spent: false };
  }

  return {
    spent: true,
    txid: outspend.txid,
    vin: outspend.vin,
    ...toBlock(outspend.status),
  };
};

const toHistoryOutpoint = (
  vin: ChainHistoryResponse[number]["vin"][number],
): ChainHistoryOutpoint =>
  vin.txid === null || vin.vout === null
    ? { txid: null, vout: null }
    : { txid: vin.txid, vout: vin.vout };

const toObservedHistory = (
  page: ChainHistoryResponse,
): ChainHistoryTransaction[] =>
  page.map((transaction) => ({
    txid: transaction.txid,
    ...toBlock(transaction.status),
    vin: transaction.vin.map(toHistoryOutpoint),
    vout: transaction.vout.map((output) => ({
      n: output.n,
      valueSats: output.value,
      address: output.scriptpubkey_address,
    })),
  }));

export const createChainQueryPort = (): ChainQueryPort => ({
  history: async (address, afterTxid) => {
    try {
      const answer = await unwrapApi(
        afterTxid === undefined
          ? apiClient.api.v1.chain.history.$get({ query: { address } })
          : apiClient.api.v1.chain.history.$get({
              query: { address, afterTxid },
            }),
      );

      return toObservedHistory(answer);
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
  outspend: async (txid, vout) => {
    try {
      const answer = await unwrapApi(
        apiClient.api.v1.chain.outspend.$get({
          query: { txid, vout: `${vout}` },
        }),
      );

      return toObservedOutspend(answer);
    } catch (error) {
      throw toChainQueryFailure(error);
    }
  },
  transaction: async (txid) => {
    try {
      const answer = await unwrapApi(
        apiClient.api.v1.chain.transaction.$get({ query: { txid } }),
      );

      return { feeSats: answer.fee };
    } catch (error) {
      throw toChainQueryFailure(error);
    }
  },
});
