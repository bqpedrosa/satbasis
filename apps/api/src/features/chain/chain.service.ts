import {
  type AppError,
  ChainHistoryLimitExceededError,
  ChainRateLimitedError,
  ChainTransactionNotFoundError,
  ChainUpstreamError,
  ChainUpstreamInvalidPayloadError,
  ChainUpstreamTimeoutError,
  ChainUpstreamUnreachableError,
  ChainUtxoLimitExceededError,
} from "../../lib";
import type { ChainPort, ChainQueryFailure } from "./chain.port";
import type {
  ChainHistoryResponse,
  ChainOutspendResponse,
  ChainTipResponse,
  ChainTransactionResponse,
  ChainUtxosResponse,
} from "./chain.schema";

const raiseFailure = (
  failure: ChainQueryFailure,
  refusal: () => AppError,
): never => {
  switch (failure.reason) {
    case "rate-limited":
      throw new ChainRateLimitedError(
        "The chain upstream is rate limiting this relay",
        failure.retryAfterMs === undefined
          ? undefined
          : { retryAfterMs: failure.retryAfterMs },
      );
    case "refused":
      throw refusal();
    case "upstream-error":
      throw new ChainUpstreamError(
        `Chain upstream responded with status ${failure.status}`,
        { status: failure.status },
      );
    case "timeout":
      throw new ChainUpstreamTimeoutError(
        "Chain upstream did not answer within the timeout",
      );
    case "unreachable":
      throw new ChainUpstreamUnreachableError(
        "The chain upstream could not be reached",
      );
    case "invalid-payload":
      throw new ChainUpstreamInvalidPayloadError(
        "Chain upstream returned an unexpected payload",
      );
  }
};

export const fetchChainUtxos = async (
  port: ChainPort,
  address: string,
): Promise<ChainUtxosResponse> => {
  const result = await port.fetchUtxos(address);

  return result.ok
    ? result.data
    : raiseFailure(
        result.failure,
        () =>
          new ChainUtxoLimitExceededError(
            "The chain upstream refused an address with too many unspent outputs",
          ),
      );
};

export const fetchChainHistory = async (
  port: ChainPort,
  address: string,
  cursor?: string,
): Promise<ChainHistoryResponse> => {
  const result = await port.fetchHistory(address, cursor);

  return result.ok
    ? result.data
    : raiseFailure(
        result.failure,
        () =>
          new ChainHistoryLimitExceededError(
            "The chain upstream refused a history page beyond its limit",
          ),
      );
};

export const fetchChainTip = async (
  port: ChainPort,
): Promise<ChainTipResponse> => {
  const result = await port.fetchTipHeight();

  return result.ok
    ? { height: result.data }
    : raiseFailure(
        result.failure,
        () =>
          new ChainUpstreamError("The chain upstream refused the tip query"),
      );
};

export const fetchChainOutspend = async (
  port: ChainPort,
  txid: string,
  vout: number,
): Promise<ChainOutspendResponse> => {
  const result = await port.fetchOutspend(txid, vout);

  return result.ok
    ? result.data
    : raiseFailure(
        result.failure,
        () =>
          new ChainUpstreamError(
            "The chain upstream refused an outspend query",
          ),
      );
};

export const fetchChainTransaction = async (
  port: ChainPort,
  txid: string,
): Promise<ChainTransactionResponse> => {
  const result = await port.fetchTransaction(txid);

  if (result.ok) {
    return result.data;
  }

  const refusal = result.failure;

  return raiseFailure(refusal, () =>
    refusal.reason === "refused" && refusal.status === 404
      ? new ChainTransactionNotFoundError(
          "The chain upstream does not know the transaction",
        )
      : new ChainUpstreamError(
          "The chain upstream refused a transaction query",
        ),
  );
};
