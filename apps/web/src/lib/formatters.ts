export const DEFAULT_CURRENCY = "USD";

const BTC_SATS_EXPONENT = 8;
const PERCENT_FRACTION_DIGITS = 2;

type FiatFormatOptions = {
  minorUnit?: number;
};

const getDefaultMinorUnit = (currency: string, locale: string): number => {
  try {
    return (
      new Intl.NumberFormat(locale, {
        style: "currency",
        currency,
      }).resolvedOptions().maximumFractionDigits ?? 2
    );
  } catch {
    return 2;
  }
};

const resolveMinorUnit = (
  currency: string,
  locale: string,
  minorUnit?: number,
): number => minorUnit ?? getDefaultMinorUnit(currency, locale);

export const fromMinorUnits = (
  amount: number | bigint,
  minorUnit: number,
): number => {
  const divisor = 10 ** minorUnit;

  return typeof amount === "bigint"
    ? Number(amount) / divisor
    : amount / divisor;
};

export const toMinorUnits = (amount: number, minorUnit: number): number =>
  Math.round(amount * 10 ** minorUnit);

export const formatFiat = (
  amount: number | bigint,
  currency: string,
  locale: string,
  options: FiatFormatOptions = {},
): string => {
  const minorUnit = resolveMinorUnit(currency, locale, options.minorUnit);

  return new Intl.NumberFormat(locale, {
    style: "currency",
    currency,
    minimumFractionDigits: minorUnit,
    maximumFractionDigits: minorUnit,
  }).format(fromMinorUnits(amount, minorUnit));
};

export const formatSats = (sats: number | bigint, locale: string): string =>
  new Intl.NumberFormat(locale, { maximumFractionDigits: 0 }).format(sats);

export const formatBtc = (sats: number | bigint, locale: string): string =>
  new Intl.NumberFormat(locale, {
    minimumFractionDigits: BTC_SATS_EXPONENT,
    maximumFractionDigits: BTC_SATS_EXPONENT,
  }).format(Number(sats) / 10 ** BTC_SATS_EXPONENT);

const percentFormatter = (
  locale: string,
  signDisplay: Intl.NumberFormatOptions["signDisplay"],
): Intl.NumberFormat =>
  new Intl.NumberFormat(locale, {
    style: "percent",
    minimumFractionDigits: PERCENT_FRACTION_DIGITS,
    maximumFractionDigits: PERCENT_FRACTION_DIGITS,
    signDisplay,
  });

export const formatPercent = (ratio: number, locale: string): string =>
  percentFormatter(locale, "auto").format(ratio);

export type DeltaFormat =
  | { unit: "percent" }
  | { unit: "fiat"; currency: string; minorUnit?: number };

export const formatSignedDelta = (
  value: number | bigint,
  locale: string,
  format: DeltaFormat,
): string => {
  if (format.unit === "percent") {
    return percentFormatter(locale, "exceptZero").format(Number(value));
  }

  const minorUnit = resolveMinorUnit(format.currency, locale, format.minorUnit);

  return new Intl.NumberFormat(locale, {
    style: "currency",
    currency: format.currency,
    minimumFractionDigits: minorUnit,
    maximumFractionDigits: minorUnit,
    signDisplay: "exceptZero",
  }).format(fromMinorUnits(value, minorUnit));
};
