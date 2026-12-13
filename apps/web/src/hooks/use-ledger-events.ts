"use client";

import { keepPreviousData, useQuery } from "@tanstack/react-query";
import type { LedgerEventType, LedgerOrder } from "@zk-sats/core";
import { QUERY_KEYS } from "@/lib";
import { queryEventPage } from "@/lib/db";

const PAGE_LIMIT = 20;

type UseLedgerEventsParams = {
  type?: LedgerEventType | null;
  order?: LedgerOrder;
  page?: number;
};

export const useLedgerEvents = ({
  type = null,
  order = "desc",
  page = 1,
}: UseLedgerEventsParams = {}) => {
  const query = useQuery({
    queryKey: QUERY_KEYS.ledger.events({
      type,
      order,
      page,
    }),
    queryFn: () =>
      queryEventPage({
        page,
        pageSize: PAGE_LIMIT,
        order,
        ...(type === null ? {} : { type }),
      }),
    placeholderData: keepPreviousData,
  });

  const total = query.data?.total ?? 0;
  const totalPages = Math.max(1, Math.ceil(total / PAGE_LIMIT));

  return {
    ...query,
    page,
    total,
    totalPages,
    hasNextPage: page < totalPages,
    hasPreviousPage: page > 1,
  };
};
