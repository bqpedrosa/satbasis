import { z } from "zod";

export const STRIKE_DEPOSIT_STATES = [
  "NEW",
  "PENDING",
  "COMPLETED",
  "FAILED",
  "REVERSED",
] as const;

export type StrikeDepositState = (typeof STRIKE_DEPOSIT_STATES)[number];

export const strikeMoneySchema = z.object({
  amount: z.string(),
  currency: z.string().min(1),
});

export const strikeDepositItemSchema = z.object({
  id: z.string().min(1),
  amount: strikeMoneySchema,
  fee: strikeMoneySchema,
  totalAmount: strikeMoneySchema,
  state: z.enum(STRIKE_DEPOSIT_STATES),
  failureReason: z.string().optional(),
});

export const depositsPayloadSchema = z.object({
  items: z.array(strikeDepositItemSchema),
  count: z.number(),
  isCountUnknown: z.boolean(),
});

export type StrikeMoney = z.infer<typeof strikeMoneySchema>;

export type StrikeDepositItem = z.infer<typeof strikeDepositItemSchema>;

export type StrikeDepositsPayload = z.infer<typeof depositsPayloadSchema>;
