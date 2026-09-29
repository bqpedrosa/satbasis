"use client";

import {
  LEDGER_EVENT_TYPES,
  LEDGER_ORDERS,
  type LedgerEventType,
  type LedgerOrder,
} from "@zk-sats/core";
import { usePathname, useRouter, useSearchParams } from "next/navigation";

export const TYPE_PARAM = "type";
export const ORDER_PARAM = "order";

const parseType = (value: string | null): LedgerEventType | null =>
  LEDGER_EVENT_TYPES.find((candidate) => candidate === value) ?? null;

const parseOrder = (value: string | null): LedgerOrder =>
  LEDGER_ORDERS.find((candidate) => candidate === value) ?? "desc";

export const useActivityFilters = () => {
  const searchParams = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();
  const type = parseType(searchParams.get(TYPE_PARAM));
  const order = parseOrder(searchParams.get(ORDER_PARAM));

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

    replace(params);
  };

  const setOrder = (next: LedgerOrder) => {
    const params = new URLSearchParams(searchParams.toString());

    if (next === "desc") {
      params.delete(ORDER_PARAM);
    } else {
      params.set(ORDER_PARAM, next);
    }

    replace(params);
  };

  const toggleOrder = () => setOrder(order === "desc" ? "asc" : "desc");

  return { type, order, setType, toggleOrder };
};
