"use client";

import { keepPreviousData, useQuery } from "@tanstack/react-query";
import type { LedgerEventType, LedgerOrder } from "@zk-sats/core";
import { useState } from "react";
import { apiClient, QUERY_KEYS, unwrapApi } from "@/lib";

const PAGE_LIMIT = 20;

type UseLedgerEventsParams = {
  type?: LedgerEventType | null;
  order?: LedgerOrder;
};

export const useLedgerEvents = ({
  type = null,
  order = "desc",
}: UseLedgerEventsParams = {}) => {
  const filterKey = `${type ?? "all"}:${order}`;
  const [activeFilterKey, setActiveFilterKey] = useState(filterKey);
  const [pageIndex, setPageIndex] = useState(0);
  const [cursors, setCursors] = useState<Array<string | null>>([null]);

  if (filterKey !== activeFilterKey) {
    setActiveFilterKey(filterKey);
    setPageIndex(0);
    setCursors([null]);
  }

  const cursor = cursors[pageIndex] ?? null;

  const query = useQuery({
    queryKey: QUERY_KEYS.ledger.events({ type, order, cursor }),
    queryFn: () =>
      unwrapApi(
        apiClient.api.v1.ledger.events.$get({
          query: {
            limit: String(PAGE_LIMIT),
            order,
            ...(cursor === null ? {} : { cursor }),
            ...(type === null ? {} : { type }),
          },
        }),
      ),
    placeholderData: keepPreviousData,
  });

  const hasNextPage = query.data?.pagination.hasNextPage ?? false;
  const hasPreviousPage = pageIndex > 0;

  const goToNextPage = () => {
    const nextCursor = query.data?.pagination.nextCursor;

    if (nextCursor === null || nextCursor === undefined) {
      return;
    }

    setCursors((previous) => {
      const next = previous.slice(0, pageIndex + 1);
      next[pageIndex + 1] = nextCursor;
      return next;
    });
    setPageIndex((index) => index + 1);
  };

  const goToPreviousPage = () => {
    setPageIndex((index) => Math.max(index - 1, 0));
  };

  return {
    ...query,
    pageIndex,
    hasNextPage,
    hasPreviousPage,
    goToNextPage,
    goToPreviousPage,
  };
};
