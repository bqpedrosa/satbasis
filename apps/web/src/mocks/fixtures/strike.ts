export const STRIKE_BTC_BALANCE_ROW = {
  currency: "BTC",
  current: "0.00000000",
  pending: "0.00000000",
  outgoing: "0.00000000",
  reserved: "0.00000000",
  available: "0.00000000",
  total: "0.00000000",
};

export const STRIKE_USD_BALANCE_ROW = {
  currency: "USD",
  current: "0.00",
  pending: "0.00",
  outgoing: "0.00",
  reserved: "0.00",
  available: "0.00",
  total: "0.00",
};

export const STRIKE_STACK_BALANCE_ROW = {
  ...STRIKE_BTC_BALANCE_ROW,
  pending: "0.00010000",
  reserved: "0.00020000",
  outgoing: "0.00030000",
  available: "0.00070000",
  stacks: [{ name: "Vacation", amount: "0.00050000" }],
};

export const STRIKE_UNUSABLE_BALANCE_ROW = {
  ...STRIKE_BTC_BALANCE_ROW,
  current: "0.000000001",
};

const MONEY_ZERO = { amount: "0.00", currency: "USD" };

export const STRIKE_COMPLETED_DEPOSIT = {
  id: "c0ffee00-0000-4000-8000-000000000001",
  amount: { amount: "100.00", currency: "USD" },
  fee: MONEY_ZERO,
  totalAmount: { amount: "100.00", currency: "USD" },
  state: "COMPLETED",
};

export const STRIKE_OVERFLOW_DEPOSITS = Array.from(
  { length: 40 },
  (_, index) => ({
    id: `overflow-deposit-${index + 1}`,
    amount: { amount: "100.00", currency: "USD" },
    fee: MONEY_ZERO,
    totalAmount: { amount: "100.00", currency: "USD" },
    state: "COMPLETED",
  }),
);
