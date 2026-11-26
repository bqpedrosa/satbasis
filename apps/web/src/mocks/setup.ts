import "fake-indexeddb/auto";
import { afterAll, afterEach, beforeAll, beforeEach } from "vitest";
import { clearPriceSeries } from "@/lib/db";
import { resetLedgerStore } from "./ledger-store";
import { server } from "./server";
import { resetSourceStore } from "./source-store";

beforeAll(() => {
  server.listen({ onUnhandledRequest: "error" });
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
