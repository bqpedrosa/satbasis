import {
  BASIS_PROVENANCES,
  LEDGER_EVENT_TYPES,
  LEDGER_ORDERS,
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

export const ledgerEventResponseSchema = z.object({
  id: z.string(),
  createdAt: z.number(),
  updatedAt: z.number(),
  type: z.enum(LEDGER_EVENT_TYPES),
  occurredAt: z.number(),
  settlementCurrency: z.string(),
  amountMinor: z.number(),
  sats: z.number(),
  feeSats: z.number().nullable(),
  description: z.string().nullable(),
  note: z.string().nullable(),
  sourceId: z.string().nullable(),
  sourceLabel: z.string().nullable(),
  counterparty: z.string().nullable(),
  externalId: z.string().nullable(),
  txid: z.string().nullable(),
  pairedEventId: z.string().nullable(),
  classification: z.enum(RECEIPT_CLASSIFICATIONS).nullable(),
  basisProvenance: z.enum(BASIS_PROVENANCES),
});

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
