import { z } from "zod";
import { LEDGER_EVENT_TYPES } from "../contract";

export const deletedEventSchema = z.object({
  id: z.string().min(1),
  deletedAt: z.number().int(),
  occurredAt: z.number().int().optional(),
  type: z.enum(LEDGER_EVENT_TYPES).optional(),
  sats: z.number().int().nonnegative().optional(),
  sourceLabel: z.string().nullable().optional(),
  description: z.string().nullable().optional(),
});

export type DeletedEvent = z.infer<typeof deletedEventSchema>;
