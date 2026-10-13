import { base64, utf8 } from "@scure/base";

const INVALID_CURSOR_MESSAGE = "Invalid ledger event cursor";

export type LedgerEventCursor = [occurredAt: number, id: string];

export const encodeLedgerEventCursor = ([
  occurredAt,
  id,
]: LedgerEventCursor): string =>
  base64.encode(utf8.decode(JSON.stringify([occurredAt, id])));

export const decodeLedgerEventCursor = (cursor: string): LedgerEventCursor => {
  let parsed: unknown;

  try {
    parsed = JSON.parse(utf8.encode(base64.decode(cursor)));
  } catch {
    throw new Error(INVALID_CURSOR_MESSAGE);
  }

  if (
    !Array.isArray(parsed) ||
    parsed.length !== 2 ||
    typeof parsed[0] !== "number" ||
    typeof parsed[1] !== "string"
  ) {
    throw new Error(INVALID_CURSOR_MESSAGE);
  }

  return [parsed[0], parsed[1]];
};
