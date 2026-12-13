"use client";

import {
  LEDGER_EVENT_TYPES,
  LEDGER_ORDERS,
  type LedgerEventType,
  type LedgerOrder,
} from "@zk-sats/core";
import { usePathname, useRouter, useSearchParams } from "next/navigation";

const TYPE_PARAM = "type";
const SOURCE_PARAM = "sourceId";
const ORDER_PARAM = "order";
const PAGE_PARAM = "page";

const parseType = (value: string | null): LedgerEventType | null =>
  LEDGER_EVENT_TYPES.find((candidate) => candidate === value) ?? null;

const parseOrder = (value: string | null): LedgerOrder =>
  LEDGER_ORDERS.find((candidate) => candidate === value) ?? "desc";

const parsePage = (value: string | null): number => {
  if (value === null) {
    return 1;
  }

  const parsed = Number(value);

  return Number.isInteger(parsed) && parsed >= 1 ? parsed : 1;
};

export const useActivityFilters = () => {
  const searchParams = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();
  const type = parseType(searchParams.get(TYPE_PARAM));
  const sourceId = searchParams.get(SOURCE_PARAM);
  const order = parseOrder(searchParams.get(ORDER_PARAM));
  const page = parsePage(searchParams.get(PAGE_PARAM));

  const replace = (params: URLSearchParams) => {
    const query = params.toString();

    router.replace(query ? `${pathname}?${query}` : pathname, {
      scroll: false,
    });
  };

  const setType = (next: LedgerEventType | null) => {
    const params = new URLSearchParams(searchParams.toString());

    if (next === null) {
      params.delete(TYPE_PARAM);
    } else {
      params.set(TYPE_PARAM, next);
    }

    params.delete(PAGE_PARAM);
    replace(params);
  };

  const setSourceId = (next: string | null) => {
    const params = new URLSearchParams(searchParams.toString());

    if (next === null) {
      params.delete(SOURCE_PARAM);
    } else {
      params.set(SOURCE_PARAM, next);
    }

    params.delete(PAGE_PARAM);
    replace(params);
  };

  const setOrder = (next: LedgerOrder) => {
    const params = new URLSearchParams(searchParams.toString());

    if (next === "desc") {
      params.delete(ORDER_PARAM);
    } else {
      params.set(ORDER_PARAM, next);
    }

    params.delete(PAGE_PARAM);
    replace(params);
  };

  const toggleOrder = () => setOrder(order === "desc" ? "asc" : "desc");

  const setPage = (next: number) => {
    const params = new URLSearchParams(searchParams.toString());

    if (next <= 1) {
      params.delete(PAGE_PARAM);
    } else {
      params.set(PAGE_PARAM, String(next));
    }

    replace(params);
  };

  return {
    type,
    sourceId,
    order,
    page,
    setType,
    setSourceId,
    toggleOrder,
    setPage,
  };
};
