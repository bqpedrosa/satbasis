import type { Currency } from "@satbasis/core";
import type { z } from "zod";
import {
  env,
  PriceProviderError,
  PriceProviderInvalidResponseError,
  requestUpstreamJson,
} from "../../lib";
import {
  appendCurrentPrice,
  type HistoricalPriceProviderResponse,
  historicalPriceProviderSchema,
  type SpotPriceProviderResponse,
  spotPriceProviderSchema,
  toPriceSeries,
} from "./price.provider";
import type { PriceSeriesResponse } from "./price.schema";

const PROVIDER_HISTORICAL_PATH = "/api/v1/historical-price";
const PROVIDER_SPOT_PATH = "/api/v1/prices";

const requestProviderJson = async <T>(
  schema: z.ZodType<T>,
  path: string,
  signal?: AbortSignal,
): Promise<T> => {
  const result = await requestUpstreamJson(
    schema,
    `${env.PRICE_PROVIDER_BASE_URL}${path}`,
    signal,
  );

  if (!result.ok) {
    if (result.failure.reason === "request") {
      throw new PriceProviderError(
        `Price provider responded with status ${result.failure.status}`,
      );
    }

    if (result.failure.reason === "unreachable") {
      throw new PriceProviderError("The price provider could not be reached");
    }

    throw new PriceProviderInvalidResponseError(
      "Price provider returned an unexpected payload",
    );
  }

  return result.data;
};

export const fetchPriceSeries = async (
  currency: Currency,
  signal?: AbortSignal,
): Promise<PriceSeriesResponse> => {
  const [historical, spot] = await Promise.all([
    requestProviderJson<HistoricalPriceProviderResponse>(
      historicalPriceProviderSchema,
      `${PROVIDER_HISTORICAL_PATH}?currency=${encodeURIComponent(currency)}`,
      signal,
    ),
    requestProviderJson<SpotPriceProviderResponse>(
      spotPriceProviderSchema,
      PROVIDER_SPOT_PATH,
      signal,
    ).catch(() => null),
  ]);

  const { series, spotTimestamp } = appendCurrentPrice(
    toPriceSeries(historical, currency),
    spot,
  );

  return { ...series, spotTimestamp };
};
