import {
  type CursorPaginatedResponse,
  type LedgerEvent,
  type LedgerEventType,
  type LedgerOrder,
  paginateByCursor,
} from "@zk-sats/core";
import { makeDemoLedgerEvents } from "@zk-sats/core/fixtures";

type ListLedgerEventsParams = {
  cursor?: string | null;
  limit?: number;
  direction?: "forward" | "backward";
  order?: LedgerOrder;
  type?: LedgerEventType;
};

export const getDemoLedgerEvents = (): LedgerEvent[] => makeDemoLedgerEvents();

export const listDemoLedgerEvents = ({
  cursor = null,
  limit,
  direction = "forward",
  order = "desc",
  type,
}: ListLedgerEventsParams = {}): CursorPaginatedResponse<LedgerEvent> => {
  const events = getDemoLedgerEvents();
  const filtered =
    type === undefined ? events : events.filter((event) => event.type === type);
  const ordered = [...filtered].sort((left, right) =>
    order === "asc"
      ? left.occurredAt - right.occurredAt || left.id.localeCompare(right.id)
      : right.occurredAt - left.occurredAt || left.id.localeCompare(right.id),
  );

  return paginateByCursor(ordered, { cursor, limit, direction });
};
