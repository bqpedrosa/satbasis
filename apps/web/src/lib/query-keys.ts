import type { LedgerEventType, LedgerOrder } from "@satbasis/core";
import type { Currency } from "./currency";

const FX_KEYS = {
  all: ["fx"] as const,
  series: ["fx", "series"] as const,
};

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
  allEvents: ["ledger", "all-events"] as const,
  deletedEvents: ["ledger", "deleted-events"] as const,
  deletedEventRecords: ["ledger", "deleted-event-records"] as const,
  eventCount: ["ledger", "event-count"] as const,
  sourceEventCount: (sourceId: string) =>
    [...LEDGER_KEYS.all, "source-event-count", sourceId] as const,
  groups: ["ledger", "groups"] as const,
  counterparts: (ids: readonly string[]) =>
    [...LEDGER_KEYS.all, "counterparts", [...ids].sort()] as const,
  groupSummary: (groupId: string) =>
    [...LEDGER_KEYS.all, "group-summary", groupId] as const,
  events: (params: {
    basis?: "noRecordedBasis" | null;
    ids?: readonly string[] | null;
    type: LedgerEventType | null;
    sourceId?: string | null;
    from?: number | null;
    to?: number | null;
    order: LedgerOrder;
    page: number;
  }) =>
    [
      ...LEDGER_KEYS.all,
      "events",
      {
        basis: params.basis ?? "all",
        ids: params.ids == null ? "all" : [...new Set(params.ids)].sort(),
        type: params.type ?? "all",
        sourceId: params.sourceId ?? "all",
        from: params.from ?? "all",
        to: params.to ?? "all",
        order: params.order,
        page: params.page,
      },
    ] as const,
};

const STATEMENT_KEYS = {
  all: ["statements"] as const,
  forSource: (sourceId: string) => [...STATEMENT_KEYS.all, sourceId] as const,
};

const WALLET_KEYS = {
  all: ["wallets"] as const,
  summaries: (walletIds: readonly string[]) =>
    [...WALLET_KEYS.all, "summaries", [...walletIds].sort()] as const,
  chainState: (walletIds: readonly string[]) =>
    [...WALLET_KEYS.all, "chain-state", [...walletIds].sort()] as const,
  utxos: (walletId: string) => [...WALLET_KEYS.all, "utxos", walletId] as const,
};

const RECONCILIATION_KEYS = {
  all: ["reconciliations"] as const,
  forSource: (sourceId: string) =>
    [...RECONCILIATION_KEYS.all, sourceId] as const,
  forSources: (sourceIds: readonly string[]) =>
    [...RECONCILIATION_KEYS.all, "for-sources", [...sourceIds].sort()] as const,
};

export const QUERY_KEYS = {
  health: {
    all: ["health"] as const,
  },
  fx: FX_KEYS,
  price: PRICE_KEYS,
  portfolio: PORTFOLIO_KEYS,
  ledger: LEDGER_KEYS,
  sources: {
    all: ["sources"] as const,
  },
  strikeKeys: {
    all: ["strike-keys"] as const,
  },
  statements: STATEMENT_KEYS,
  reconciliations: RECONCILIATION_KEYS,
  wallets: WALLET_KEYS,
};
