import type { Currency } from "../contract";

export const MINOR_UNIT_BY_CURRENCY = { EUR: 2, USD: 2 } as const;

export const SATS_PER_BITCOIN = 100_000_000;

export const rateMinorOf = (price: number, currency: Currency): number =>
  Math.round(price * 10 ** MINOR_UNIT_BY_CURRENCY[currency]);

export const valueMinorOf = (sats: number, rateMinor: number): number =>
  Number((BigInt(sats) * BigInt(rateMinor)) / BigInt(SATS_PER_BITCOIN));

export const convertMinorByFx = (
  amountMinor: number,
  numerator: number,
  denominator: number,
): number => {
  const product = BigInt(amountMinor) * BigInt(numerator);
  const divisor = BigInt(denominator);
  const quotient = product / divisor;
  const remainder = product % divisor;
  const floored =
    remainder !== BigInt(0) && product < BigInt(0)
      ? quotient - BigInt(1)
      : quotient;

  return Number(floored);
};
