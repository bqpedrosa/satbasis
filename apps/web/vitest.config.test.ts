import { describe, expect, it } from "vitest";
import { resolveConfig } from "vitest/node";

const collectWarnings = async () => {
  const warnings: string[] = [];
  const logger = {
    info: () => {},
    warn: (message: string) => {
      warnings.push(message);
    },
    warnOnce: (message: string) => {
      warnings.push(message);
    },
    error: () => {},
    clearScreen: () => {},
    hasErrorLogged: () => false,
    hasWarned: false,
  };

  await resolveConfig(
    {
      root: import.meta.dirname,
      config: "vitest.config.mts",
    },
    { customLogger: logger },
  );

  return warnings;
};

describe("vitest config", () => {
  it("loads the Vitest config without native-loader incompatibility warnings", async () => {
    const warnings = await collectWarnings();

    expect(
      warnings.filter((warning) =>
        warning.includes(
          "Your Vite config uses features that are unsupported by `configLoader: 'native'`",
        ),
      ),
    ).toEqual([]);
  });
});
