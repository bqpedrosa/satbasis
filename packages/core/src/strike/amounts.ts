const DECIMAL_PATTERN = /^\d+(?:\.\d+)?$/;

const parseScaled = (value: unknown, exponent: number): number | null => {
  if (typeof value !== "string") {
    return null;
  }

  const trimmed = value.trim();

  if (!DECIMAL_PATTERN.test(trimmed)) {
    return null;
  }

  const [whole = "", fraction = ""] = trimmed.split(".");
  const significant = fraction.replace(/0+$/, "");

  if (significant.length > exponent) {
    return null;
  }

  const scaled = Number(`${whole}${significant.padEnd(exponent, "0")}`);

  return Number.isSafeInteger(scaled) ? scaled : null;
};

export const parseSats = (value: unknown): number | null =>
  parseScaled(value, 8);

export const parseMinorUnits = (
  value: unknown,
  exponent: number,
): number | null => parseScaled(value, exponent);
