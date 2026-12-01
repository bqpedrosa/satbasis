import { z } from "zod";
import { MINOR_UNIT_BY_CURRENCY } from "../accounting/money";
import {
  type Currency,
  type StrikeCsvDeposit,
  SUPPORTED_CURRENCIES,
} from "../contract";
import { parseMinorUnits, type StrikeDepositItem } from "../strike";

export const exchangeDepositSchema = z.object({
  id: z.string().min(1),
  amount: z.string(),
  currency: z.string().min(1),
});

export type ExchangeDeposit = z.infer<typeof exchangeDepositSchema>;

export type DepositLine = {
  id: string;
  amount: string;
  currency: string;
  storedAmountMinor: number | null;
  storedCurrency: string | null;
  currencyMatches: boolean | null;
  amountMatches: boolean | null;
};

const minorUnitOf = (currency: string): number | null => {
  const supported = SUPPORTED_CURRENCIES.find(
    (candidate): candidate is Currency => candidate === currency,
  );

  return supported === undefined ? null : MINOR_UNIT_BY_CURRENCY[supported];
};

export const completedDepositEntries = (
  items: readonly StrikeDepositItem[],
): ExchangeDeposit[] =>
  items
    .filter((item) => item.state === "COMPLETED")
    .map((item) => ({
      id: item.id,
      amount: item.amount.amount,
      currency: item.amount.currency,
    }));

export const compareDepositLine = (
  entry: ExchangeDeposit,
  deposits: readonly StrikeCsvDeposit[],
): DepositLine => {
  const stored = deposits.find((deposit) => deposit.transactionId === entry.id);

  if (stored === undefined) {
    return {
      id: entry.id,
      amount: entry.amount,
      currency: entry.currency,
      storedAmountMinor: null,
      storedCurrency: null,
      currencyMatches: null,
      amountMatches: null,
    };
  }

  const minorUnit = minorUnitOf(entry.currency);
  const hostMinor =
    minorUnit === null ? null : parseMinorUnits(entry.amount, minorUnit);

  return {
    id: entry.id,
    amount: entry.amount,
    currency: entry.currency,
    storedAmountMinor: stored.amountMinor,
    storedCurrency: stored.settlementCurrency,
    currencyMatches:
      minorUnit !== null && entry.currency === stored.settlementCurrency,
    amountMatches: hostMinor === null ? null : hostMinor === stored.amountMinor,
  };
};

export const compareDepositLines = (
  entries: readonly ExchangeDeposit[],
  deposits: readonly StrikeCsvDeposit[],
): DepositLine[] => entries.map((entry) => compareDepositLine(entry, deposits));
