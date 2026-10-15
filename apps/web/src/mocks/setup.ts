import "fake-indexeddb/auto";
import { afterAll, afterEach, beforeAll, beforeEach } from "vitest";
import { resetLedgerStore } from "./ledger-store";
import { server } from "./server";
import { resetSourceStore } from "./source-store";

beforeAll(() => {
  server.listen({ onUnhandledRequest: "error" });
});

beforeEach(async () => {
  await resetLedgerStore();
  await resetSourceStore();
});

afterEach(() => {
  server.resetHandlers();
});

afterAll(() => {
  server.close();
});
