"use client";

import { keepPreviousData, useQuery } from "@tanstack/react-query";
import type { LedgerEventType, LedgerOrder } from "@zk-sats/core";
import { QUERY_KEYS } from "@/lib";
import { queryEventPage } from "@/lib/db";

const PAGE_LIMIT = 20;

type UseLedgerEventsParams = {
  basis?: "noRecordedBasis" | null;
  type?: LedgerEventType | null;
  sourceId?: string | null;
  from?: number | null;
  to?: number | null;
  order?: LedgerOrder;
  page?: number;
};

export const useLedgerEvents = ({
  basis = null,
  type = null,
  sourceId = null,
  from = null,
  to = null,
  order = "desc",
  page = 1,
}: UseLedgerEventsParams = {}) => {
  const query = useQuery({
    queryKey: QUERY_KEYS.ledger.events({
      basis,
      type,
      sourceId,
      from,
      to,
      order,
      page,
    }),
    queryFn: () =>
      queryEventPage({
        page,
        pageSize: PAGE_LIMIT,
        order,
        ...(basis === null ? {} : { basis }),
        ...(type === null ? {} : { type }),
        ...(sourceId === null ? {} : { sourceId }),
        ...(from === null ? {} : { from }),
        ...(to === null ? {} : { to }),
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
