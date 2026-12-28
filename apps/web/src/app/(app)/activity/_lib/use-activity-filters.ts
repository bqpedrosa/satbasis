"use client";

import {
  LEDGER_EVENT_TYPES,
  LEDGER_ORDERS,
  type LedgerEventType,
  type LedgerOrder,
} from "@satbasis/core";
import { usePathname, useRouter, useSearchParams } from "next/navigation";

const NO_RECORDED_BASIS = "noRecordedBasis";
const BASIS_PARAM = "basis";
const TYPE_PARAM = "type";
const SOURCE_PARAM = "sourceId";
const ORDER_PARAM = "order";
const PAGE_PARAM = "page";
const FROM_PARAM = "from";
const TO_PARAM = "to";
const IDS_PARAM = "ids";

const parseType = (value: string | null): LedgerEventType | null =>
  LEDGER_EVENT_TYPES.find((candidate) => candidate === value) ?? null;

const parseBasis = (value: string | null): typeof NO_RECORDED_BASIS | null =>
  value === NO_RECORDED_BASIS ? NO_RECORDED_BASIS : null;

const parseIds = (values: string[]): string[] | null => {
  const selected = values.filter((value) => value !== "");

  return selected.length === 0 ? null : selected;
};

const parseOrder = (value: string | null): LedgerOrder =>
  LEDGER_ORDERS.find((candidate) => candidate === value) ?? "desc";

const parsePage = (value: string | null): number => {
  if (value === null) {
    return 1;
  }

  const parsed = Number(value);

  return Number.isInteger(parsed) && parsed >= 1 ? parsed : 1;
};

const parseCalendarDate = (value: string | null): Date | null => {
  if (value === null) {
    return null;
  }

  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);

  if (match === null) {
    return null;
  }

  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const date = new Date(year, month - 1, day);

  return date.getFullYear() === year &&
    date.getMonth() === month - 1 &&
    date.getDate() === day
    ? date
    : null;
};

const followingLocalMidnightMs = (date: Date): number =>
  new Date(date.getFullYear(), date.getMonth(), date.getDate() + 1).getTime();

export const useActivityFilters = () => {
  const searchParams = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();
  const basis = parseBasis(searchParams.get(BASIS_PARAM));
  const ids = parseIds(searchParams.getAll(IDS_PARAM));
  const type = parseType(searchParams.get(TYPE_PARAM));
  const sourceId = searchParams.get(SOURCE_PARAM);
  const order = parseOrder(searchParams.get(ORDER_PARAM));
  const page = parsePage(searchParams.get(PAGE_PARAM));
  const fromRaw = searchParams.get(FROM_PARAM);
  const toRaw = searchParams.get(TO_PARAM);
  const fromDate = parseCalendarDate(fromRaw);
  const toDate = parseCalendarDate(toRaw);
  const from = fromDate === null ? null : fromRaw;
  const to = toDate === null ? null : toRaw;
  const fromMs = fromDate?.getTime() ?? null;
  const toMs = toDate === null ? null : followingLocalMidnightMs(toDate);

  const replace = (params: URLSearchParams) => {
    const query = params.toString();

    router.replace(query ? `${pathname}?${query}` : pathname, {
      scroll: false,
    });
  };

  const setParamAndResetPage = (param: string, next: string | null) => {
    const params = new URLSearchParams(searchParams.toString());

    if (next === null) {
      params.delete(param);
    } else {
      params.set(param, next);
    }

    params.delete(PAGE_PARAM);
    replace(params);
  };

  const setBasis = (next: typeof NO_RECORDED_BASIS | null) =>
    setParamAndResetPage(BASIS_PARAM, next);

  const setType = (next: LedgerEventType | null) =>
    setParamAndResetPage(TYPE_PARAM, next);

  const setSourceId = (next: string | null) =>
    setParamAndResetPage(SOURCE_PARAM, next);

  const setFrom = (next: string | null) =>
    setParamAndResetPage(FROM_PARAM, next);

  const setTo = (next: string | null) => setParamAndResetPage(TO_PARAM, next);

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
    basis,
    ids,
    setBasis,
    setType,
    setSourceId,
    setFrom,
    setTo,
    toggleOrder,
    setPage,
    type,
    sourceId,
    order,
    page,
    from,
    to,
    fromMs,
    toMs,
  };
};
