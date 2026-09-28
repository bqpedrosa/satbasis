import type { Currency, PortfolioSnapshot } from "@zk-sats/core";
import { fetchPriceSeries } from "../price";
import { toPortfolioSnapshot } from "./portfolio.provider";

export const fetchPortfolioSnapshot = async (
  currency: Currency,
  signal?: AbortSignal,
): Promise<PortfolioSnapshot> => {
  const series = await fetchPriceSeries(currency, signal);

  return toPortfolioSnapshot(series);
};
