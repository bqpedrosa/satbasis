import "fake-indexeddb/auto";
import { afterAll, afterEach, beforeAll, beforeEach } from "vitest";
import { clearPriceSeries } from "@/lib/db";
import { resetLedgerStore } from "./ledger-store";
import { server } from "./server";
import { resetSourceStore } from "./source-store";

if (typeof location === "undefined") {
  Object.defineProperty(globalThis, "location", {
    configurable: true,
    value: new URL("http://localhost:3000/"),
  });
}

beforeAll(() => {
  server.listen({ onUnhandledFrame: "error" });
});

beforeEach(async () => {
  await resetLedgerStore();
  await resetSourceStore();
  await clearPriceSeries();
});

afterEach(() => {
  server.resetHandlers();
});

afterAll(() => {
  server.close();
});
