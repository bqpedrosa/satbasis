import { z } from "zod";

export const strikeStackSchema = z.object({
  name: z.string(),
  amount: z.string(),
});

const strikeBalanceRowSchema = z.object({
  currency: z.string().min(1),
  current: z.string(),
  pending: z.string(),
  outgoing: z.string(),
  reserved: z.string(),
  available: z.string(),
  total: z.string(),
  stacks: z.array(strikeStackSchema).optional(),
});

export const balancesPayloadSchema = z.array(strikeBalanceRowSchema);

export type StrikeStack = z.infer<typeof strikeStackSchema>;

export type StrikeBalanceRow = z.infer<typeof strikeBalanceRowSchema>;
