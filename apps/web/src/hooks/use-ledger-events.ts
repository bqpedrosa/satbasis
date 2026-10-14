"use client";

import { keepPreviousData, useQuery } from "@tanstack/react-query";
import type { LedgerEventType, LedgerOrder } from "@zk-sats/core";
import { useState } from "react";
import { QUERY_KEYS } from "@/lib";
import { queryEvents } from "@/lib/db";

const PAGE_LIMIT = 20;

type UseLedgerEventsParams = {
  type?: LedgerEventType | null;
  order?: LedgerOrder;
};

type PagePosition = {
  cursor: string | null;
  direction: "forward" | "backward";
};

const INITIAL_POSITION: PagePosition = {
  cursor: null,
  direction: "forward",
};

export const useLedgerEvents = ({
  type = null,
  order = "desc",
}: UseLedgerEventsParams = {}) => {
  const filterKey = `${type ?? "all"}:${order}`;
  const [activeFilterKey, setActiveFilterKey] = useState(filterKey);
  const [position, setPosition] = useState<PagePosition>(INITIAL_POSITION);
  const [pageNumber, setPageNumber] = useState(0);

  if (filterKey !== activeFilterKey) {
    setActiveFilterKey(filterKey);
    setPosition(INITIAL_POSITION);
    setPageNumber(0);
  }

  const query = useQuery({
    queryKey: QUERY_KEYS.ledger.events({
      type,
      order,
      cursor: position.cursor,
      direction: position.direction,
    }),
    queryFn: () =>
      queryEvents({
        cursor: position.cursor,
        direction: position.direction,
        order,
        ...(type === null ? {} : { type }),
        limit: PAGE_LIMIT,
      }),
    placeholderData: keepPreviousData,
  });

  const nextCursor = query.data?.pagination.nextCursor ?? null;
  const prevCursor = query.data?.pagination.prevCursor ?? null;

  const goToNextPage = () => {
    if (nextCursor === null) {
      return;
    }

    setPosition({ cursor: nextCursor, direction: "forward" });
    setPageNumber((number) => number + 1);
  };

  const goToPreviousPage = () => {
    if (prevCursor === null) {
      return;
    }

    setPosition({ cursor: prevCursor, direction: "backward" });
    setPageNumber((number) => Math.max(number - 1, 0));
  };

  return {
    ...query,
    pageNumber,
    hasNextPage: nextCursor !== null,
    hasPreviousPage: prevCursor !== null,
    goToNextPage,
    goToPreviousPage,
  };
};
