import {
  LEDGER_EVENT_TYPES,
  LEDGER_ORDERS,
  ledgerEventSchema,
  RECEIPT_CLASSIFICATIONS,
} from "@zk-sats/core";
import { z } from "zod";

export const ledgerEventsQuerySchema = z.object({
  cursor: z.string().min(1).optional(),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  direction: z.enum(["forward", "backward"]).default("forward"),
  order: z.enum(LEDGER_ORDERS).default("desc"),
  type: z.enum(LEDGER_EVENT_TYPES).optional(),
});

export type LedgerEventsQuery = z.infer<typeof ledgerEventsQuerySchema>;

export const ledgerEventResponseSchema = ledgerEventSchema;

export type LedgerEventResponse = z.infer<typeof ledgerEventResponseSchema>;

export const ledgerEventsResponseSchema = z.object({
  data: z.array(ledgerEventResponseSchema),
  pagination: z.object({
    nextCursor: z.string().nullable(),
    prevCursor: z.string().nullable(),
    hasNextPage: z.boolean(),
  }),
});

export type LedgerEventsResponse = z.infer<typeof ledgerEventsResponseSchema>;

export const ledgerEventParamSchema = z.object({
  id: z.string().min(1),
});

export type LedgerEventParam = z.infer<typeof ledgerEventParamSchema>;

export const pairLedgerEventRequestBodySchema = z.object({
  counterpartId: z.string().min(1),
});

export type PairLedgerEventRequestBody = z.infer<
  typeof pairLedgerEventRequestBodySchema
>;

export const classifyLedgerEventRequestBodySchema = z.object({
  classification: z.enum(RECEIPT_CLASSIFICATIONS),
  basisMinor: z.number().int().nonnegative(),
});

export type ClassifyLedgerEventRequestBody = z.infer<
  typeof classifyLedgerEventRequestBodySchema
>;
