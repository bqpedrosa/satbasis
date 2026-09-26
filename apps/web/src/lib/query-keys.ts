import type { Currency } from "./currency";

const PRICE_KEYS = {
  all: ["price", "BTC"] as const,
  series: (currency: Currency) => [...PRICE_KEYS.all, currency] as const,
};

export const QUERY_KEYS = {
  health: {
    all: ["health"] as const,
  },
  price: PRICE_KEYS,
};
