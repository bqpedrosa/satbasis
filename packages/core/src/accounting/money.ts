import type { Currency } from "../contract";

export const MINOR_UNIT_BY_CURRENCY = { EUR: 2, USD: 2 } as const;

export const SATS_PER_BITCOIN = 100_000_000;

export const rateMinorOf = (price: number, currency: Currency): number =>
  Math.round(price * 10 ** MINOR_UNIT_BY_CURRENCY[currency]);

export const valueMinorOf = (sats: number, rateMinor: number): number =>
  Number((BigInt(sats) * BigInt(rateMinor)) / BigInt(SATS_PER_BITCOIN));
