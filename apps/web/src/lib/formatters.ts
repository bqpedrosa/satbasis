const BTC_SATS_EXPONENT = 8;
const PERCENT_FRACTION_DIGITS = 2;
const FX_RATE_MAX_FRACTION_DIGITS = 6;
const MS_PER_MINUTE = 60_000;
const MS_PER_HOUR = 3_600_000;
const MS_PER_DAY = 86_400_000;

type FiatScale = "minor" | "major";

type FiatFormatOptions = {
  scale: FiatScale;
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

const toFiatAmount = (
  amount: number | bigint,
  scale: FiatScale,
  minorUnit: number,
): number =>
  scale === "major" ? Number(amount) : fromMinorUnits(amount, minorUnit);

const fiatFormatter = (
  currency: string,
  locale: string,
  minorUnit: number,
  signDisplay?: Intl.NumberFormatOptions["signDisplay"],
): Intl.NumberFormat =>
  new Intl.NumberFormat(locale, {
    style: "currency",
    currency,
    minimumFractionDigits: minorUnit,
    maximumFractionDigits: minorUnit,
    signDisplay,
  });

export const formatFiat = (
  amount: number | bigint,
  currency: string,
  locale: string,
  options: FiatFormatOptions,
): string => {
  const minorUnit = resolveMinorUnit(currency, locale, options.minorUnit);

  return fiatFormatter(currency, locale, minorUnit).format(
    toFiatAmount(amount, options.scale, minorUnit),
  );
};

export const formatList = (values: readonly string[], locale: string): string =>
  new Intl.ListFormat(locale, { style: "long", type: "conjunction" }).format(
    values,
  );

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

export const formatMultiple = (value: number, locale: string): string =>
  new Intl.NumberFormat(locale, { maximumFractionDigits: 2 }).format(value);

export const formatFxRate = (rate: number, locale: string): string =>
  new Intl.NumberFormat(locale, {
    maximumFractionDigits: FX_RATE_MAX_FRACTION_DIGITS,
  }).format(rate);

export type DeltaFormat =
  | { unit: "percent" }
  | { unit: "fiat"; currency: string; minorUnit?: number; scale: FiatScale };

export const formatSignedDelta = (
  value: number | bigint,
  locale: string,
  format: DeltaFormat,
): string => {
  if (format.unit === "percent") {
    return percentFormatter(locale, "exceptZero").format(Number(value));
  }

  const minorUnit = resolveMinorUnit(format.currency, locale, format.minorUnit);

  return fiatFormatter(format.currency, locale, minorUnit, "exceptZero").format(
    toFiatAmount(value, format.scale, minorUnit),
  );
};

export const formatDate = (
  timestamp: number,
  locale: string,
  options: Intl.DateTimeFormatOptions,
): string => new Intl.DateTimeFormat(locale, options).format(timestamp);

const ageUnit = (
  ageMs: number,
): { unit: Intl.RelativeTimeFormatUnit; msPerUnit: number } => {
  if (ageMs < MS_PER_HOUR) {
    return { unit: "minute", msPerUnit: MS_PER_MINUTE };
  }

  if (ageMs < MS_PER_DAY) {
    return { unit: "hour", msPerUnit: MS_PER_HOUR };
  }

  return { unit: "day", msPerUnit: MS_PER_DAY };
};

export const formatAge = (ageMs: number, locale: string): string => {
  const { unit, msPerUnit } = ageUnit(ageMs);

  return new Intl.RelativeTimeFormat(locale, { numeric: "always" }).format(
    -Math.round(ageMs / msPerUnit),
    unit,
  );
};
