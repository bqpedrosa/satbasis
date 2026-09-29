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
  | 503;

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

export class LedgerEventNotFoundError extends AppError {
  readonly code = "LEDGER_EVENT_NOT_FOUND";
  readonly status = 404;

  constructor(id: string) {
    super(`Ledger event not found: ${id}`);
  }
}
