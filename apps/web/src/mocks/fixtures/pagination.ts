import type { CursorPaginatedResponse } from "@zk-sats/core";

const DEFAULT_LIMIT = 20;
const MAX_LIMIT = 100;

type CursorPageParams = {
  cursor?: string | null;
  limit?: number;
  direction?: "forward" | "backward";
};

export const paginateByCursor = <T>(
  items: T[],
  {
    cursor = null,
    limit = DEFAULT_LIMIT,
    direction = "forward",
  }: CursorPageParams = {},
): CursorPaginatedResponse<T> => {
  const safeLimit = Math.min(Math.max(limit, 1), MAX_LIMIT);

  if (direction === "backward") {
    const end = cursor === null ? items.length : Number.parseInt(cursor, 10);
    const start = Math.max(end - safeLimit, 0);

    return {
      data: items.slice(start, end),
      pagination: {
        nextCursor: end < items.length ? String(end - 1) : null,
        prevCursor: start > 0 ? String(start) : null,
        hasNextPage: end < items.length,
      },
    };
  }

  const start = cursor === null ? 0 : Number.parseInt(cursor, 10) + 1;
  const end = Math.min(start + safeLimit, items.length);
  const hasNextPage = end < items.length;

  return {
    data: items.slice(start, end),
    pagination: {
      nextCursor: hasNextPage ? String(end - 1) : null,
      prevCursor: start > 0 ? String(start) : null,
      hasNextPage,
    },
  };
};
