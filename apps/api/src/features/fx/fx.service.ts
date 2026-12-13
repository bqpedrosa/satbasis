import type { z } from "zod";
import {
  env,
  FxProviderError,
  FxProviderInvalidResponseError,
  requestUpstreamJson,
} from "../../lib";
import {
  type FxProviderResponse,
  type FxRange,
  fxProviderSchema,
  toFxSeries,
} from "./fx.provider";
import type { FxQuery, FxSeriesResponse } from "./fx.schema";

const FULL_HISTORY_START_DATE = "1999-01-01";

const requestProviderJson = async <T>(
  schema: z.ZodType<T>,
  path: string,
  signal?: AbortSignal,
): Promise<T> => {
  const result = await requestUpstreamJson(
    schema,
    `${env.FX_PROVIDER_BASE_URL}${path}`,
    signal,
  );

  if (!result.ok) {
    if (result.failure.reason === "request") {
      throw new FxProviderError(
        `FX provider responded with status ${result.failure.status}`,
      );
    }

    if (result.failure.reason === "unreachable") {
      throw new FxProviderError("The FX provider could not be reached");
    }

    throw new FxProviderInvalidResponseError(
      "FX provider returned an unexpected payload",
    );
  }

  return result.data;
};

export const fetchFxSeries = async (
  query: FxQuery,
  signal?: AbortSignal,
): Promise<FxSeriesResponse> => {
  const startDate = query.startDate ?? FULL_HISTORY_START_DATE;
  const endDate = query.endDate ?? new Date().toISOString().slice(0, 10);
  const range: FxRange = {
    startTimestamp: Date.parse(startDate),
    endTimestamp:
      query.endDate === undefined ? null : Date.parse(query.endDate),
  };
  const path = `/${startDate}..${endDate}?from=${encodeURIComponent(query.baseCurrency)}&to=${encodeURIComponent(query.quoteCurrency)}`;

  const response = await requestProviderJson<FxProviderResponse>(
    fxProviderSchema,
    path,
    signal,
  );

  return toFxSeries(response, query.baseCurrency, query.quoteCurrency, range);
};
