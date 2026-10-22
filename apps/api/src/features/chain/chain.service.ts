import {
  type AppError,
  ChainHistoryLimitExceededError,
  ChainRateLimitedError,
  ChainUpstreamError,
  ChainUpstreamInvalidPayloadError,
  ChainUpstreamTimeoutError,
  ChainUtxoLimitExceededError,
} from "../../lib";
import type { ChainPort, ChainQueryFailure } from "./chain.port";
import type {
  ChainHistoryResponse,
  ChainTipResponse,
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
        { retryAfterMs: failure.retryAfterMs },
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
): Promise<ChainHistoryResponse> => {
  const result = await port.fetchTransactionCount(address);

  return result.ok
    ? { transactionCount: result.data }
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
