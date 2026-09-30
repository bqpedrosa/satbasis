import type { LedgerEventType, LedgerOrder } from "@zk-sats/core";
import type { Currency } from "./currency";

const PRICE_KEYS = {
  all: ["price", "BTC"] as const,
  series: (currency: Currency) => [...PRICE_KEYS.all, currency] as const,
};

const PORTFOLIO_KEYS = {
  all: ["portfolio"] as const,
  snapshot: (currency: Currency) => [...PORTFOLIO_KEYS.all, currency] as const,
};

const LEDGER_KEYS = {
  all: ["ledger"] as const,
  events: ({
    type,
    order,
    cursor,
  }: {
    type: LedgerEventType | null;
    order: LedgerOrder;
    cursor: string | null;
  }) =>
    [
      ...LEDGER_KEYS.all,
      "events",
      { type: type ?? "all", order, cursor: cursor ?? "start" },
    ] as const,
};

export const QUERY_KEYS = {
  health: {
    all: ["health"] as const,
  },
  price: PRICE_KEYS,
  portfolio: PORTFOLIO_KEYS,
  ledger: LEDGER_KEYS,
  sources: {
    all: ["sources"] as const,
  },
};
