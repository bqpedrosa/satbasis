import type { StrikeCsvDeposit } from "../contract";
import type { StrikeBalanceRow, StrikeDepositItem } from "../strike";

const STRIKE_DEPOSIT_ID = "c0ffee00-0000-4000-8000-000000000001";

export const makeStrikeBalance = (
  overrides: Partial<StrikeBalanceRow> = {},
): StrikeBalanceRow => ({
  currency: "BTC",
  current: "0.00118500",
  pending: "0.00000000",
  outgoing: "0.00000000",
  reserved: "0.00000000",
  available: "0.00118500",
  total: "0.00118500",
  stacks: [],
  ...overrides,
});

export const makeStrikeDepositItem = (
  overrides: Partial<StrikeDepositItem> = {},
): StrikeDepositItem => ({
  id: STRIKE_DEPOSIT_ID,
  amount: { amount: "100.00", currency: "USD" },
  fee: { amount: "0.00", currency: "USD" },
  totalAmount: { amount: "100.00", currency: "USD" },
  state: "COMPLETED",
  ...overrides,
});

export const makeStrikeCsvDeposit = (
  overrides: Partial<StrikeCsvDeposit> = {},
): StrikeCsvDeposit => ({
  transactionId: STRIKE_DEPOSIT_ID,
  occurredAt: 1_685_620_800_000,
  settlementCurrency: "USD",
  amountMinor: 10_000,
  ...overrides,
});
