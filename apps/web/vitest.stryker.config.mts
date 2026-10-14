import { resolve } from "node:path";
import react from "@vitejs/plugin-react";
import { configDefaults, defineConfig } from "vitest/config";
import { JSDOM_TESTS } from "./vitest-shared";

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
      enabled: false,
    },
    projects: [
      {
        extends: true,
        test: {
          name: "unit-node",
          environment: "node",
          include: ["src/**/*.test.ts"],
          exclude: [...configDefaults.exclude, ...JSDOM_TESTS],
          setupFiles: ["./src/mocks/setup.ts"],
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
