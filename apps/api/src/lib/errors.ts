export type AppErrorStatus =
  | 400
  | 401
  | 403
  | 404
  | 409
  | 422
  | 429
  | 500
  | 502
  | 503
  | 504;

export abstract class AppError extends Error {
  abstract readonly code: string;
  abstract readonly status: AppErrorStatus;

  constructor(
    message: string,
    public readonly details?: unknown,
  ) {
    super(message);
    this.name = new.target.name;
  }
}

export class PriceProviderError extends AppError {
  readonly code = "PRICE_PROVIDER_ERROR";
  readonly status = 502;
}

export class PriceProviderInvalidResponseError extends AppError {
  readonly code = "PRICE_PROVIDER_INVALID_RESPONSE";
  readonly status = 502;
}

export class FxProviderError extends AppError {
  readonly code = "FX_PROVIDER_ERROR";
  readonly status = 502;
}

export class FxProviderInvalidResponseError extends AppError {
  readonly code = "FX_PROVIDER_INVALID_RESPONSE";
  readonly status = 502;
}

export class ChainUpstreamNotAllowedError extends AppError {
  readonly code = "CHAIN_UPSTREAM_NOT_ALLOWED";
  readonly status = 502;
}

export class ChainRateLimitedError extends AppError {
  readonly code = "CHAIN_RATE_LIMITED";
  readonly status = 429;
}

export class ChainOriginForbiddenError extends AppError {
  readonly code = "CHAIN_ORIGIN_FORBIDDEN";
  readonly status = 403;
}

export class ChainUtxoLimitExceededError extends AppError {
  readonly code = "CHAIN_UTXO_LIMIT_EXCEEDED";
  readonly status = 502;
}

export class ChainHistoryLimitExceededError extends AppError {
  readonly code = "CHAIN_HISTORY_LIMIT_EXCEEDED";
  readonly status = 502;
}

export class ChainUpstreamError extends AppError {
  readonly code = "CHAIN_UPSTREAM_ERROR";
  readonly status = 502;
}

export class ChainUpstreamTimeoutError extends AppError {
  readonly code = "CHAIN_UPSTREAM_TIMEOUT";
  readonly status = 504;
}

export class ChainUpstreamInvalidPayloadError extends AppError {
  readonly code = "CHAIN_UPSTREAM_INVALID_PAYLOAD";
  readonly status = 502;
}

export class ChainUpstreamUnreachableError extends AppError {
  readonly code = "CHAIN_UPSTREAM_UNREACHABLE";
  readonly status = 502;
}

export class ChainTransactionNotFoundError extends AppError {
  readonly code = "CHAIN_TRANSACTION_NOT_FOUND";
  readonly status = 502;
}
