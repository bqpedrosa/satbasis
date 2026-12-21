import { resolve } from "node:path";
import react from "@vitejs/plugin-react";
import { configDefaults, defineConfig } from "vitest/config";
import { JSDOM_TESTS } from "./vitest-shared.mjs";

export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: {
      "@": resolve(import.meta.dirname, "./src"),
    },
  },
  test: {
    passWithNoTests: false,
    coverage: {
      provider: "v8",
      enabled: true,
      reporter: ["text", "json"],
      reportsDirectory: "./coverage",
      include: ["src/**/*.ts", "src/**/*.tsx"],
      exclude: [
        "**/node_modules/**",
        "**/.next/**",
        "src/**/*.test.ts",
        "src/**/*.test.tsx",
        "src/**/*.d.ts",
        "src/**/index.ts",
        "src/mocks/**",
        "src/test/**",
        "src/app/**",
        "src/i18n/**",
        "src/components/ui/**",
      ],
      thresholds: {
        statements: 80,
        branches: 80,
        functions: 80,
        lines: 80,
      },
    },
    projects: [
      {
        extends: true,
        test: {
          name: "unit-node",
          environment: "node",
          include: ["src/**/*.test.ts", "vitest.config.test.ts"],
          exclude: [...configDefaults.exclude, ...JSDOM_TESTS],
          setupFiles: ["./src/mocks/setup.ts"],
        },
      },
      {
        extends: true,
        test: {
          name: "unit-scripts",
          environment: "node",
          include: ["scripts/**/*.test.mjs"],
          exclude: [...configDefaults.exclude],
        },
      },
      {
        extends: true,
        test: {
          name: "unit-dom",
          environment: "jsdom",
          include: ["src/**/*.test.tsx", ...JSDOM_TESTS],
          setupFiles: ["./vitest.setup.ts", "./src/mocks/setup.ts"],
        },
      },
    ],
  },
});
