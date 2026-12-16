import { expect, type Locator } from "@playwright/test";

export const expectPinnedSeparator = async (locator: Locator) => {
  const separator = await locator.evaluate((element) => {
    const style = getComputedStyle(element);

    return {
      borderRightWidth: style.borderRightWidth,
      boxShadow: style.boxShadow,
    };
  });

  const shadows: string[] = [];
  let current = "";
  let depth = 0;

  for (const character of separator.boxShadow) {
    if (character === "(") depth += 1;
    if (character === ")") depth -= 1;

    if (character === "," && depth === 0) {
      shadows.push(current);
      current = "";
    } else {
      current += character;
    }
  }
  shadows.push(current);

  const lengthsOf = (shadow: string) =>
    shadow
      .replace(/[\w-]+\([^)]*\)/g, " ")
      .split(/\s+/)
      .filter((token) => token.endsWith("px") || token === "0")
      .map((token) => Number.parseFloat(token));

  const effective = shadows.filter((shadow) =>
    lengthsOf(shadow).some((length) => length !== 0),
  );
  const rightEdgeInset = shadows.filter((shadow) => {
    const lengths = lengthsOf(shadow);

    return (
      shadow.split(/\s+/).includes("inset") &&
      lengths[0] === -1 &&
      (lengths[1] ?? 0) === 0 &&
      (lengths[2] ?? 0) === 0 &&
      (lengths[3] ?? 0) === 0
    );
  });

  expect(
    effective,
    "pinned separator has one effective box-shadow",
  ).toHaveLength(1);
  expect(
    rightEdgeInset,
    "pinned separator has one inset -1px right-edge shadow",
  ).toHaveLength(1);
  expect(
    Number.parseFloat(separator.borderRightWidth),
    "pinned separator has no right border",
  ).toBe(0);
};
