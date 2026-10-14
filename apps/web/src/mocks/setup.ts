import "fake-indexeddb/auto";
import { afterAll, afterEach, beforeAll, beforeEach } from "vitest";
import { resetSourcesStore } from "@/lib/sources-store";
import { resetLedgerStore } from "./ledger-store";
import { server } from "./server";

beforeAll(() => {
  server.listen({ onUnhandledRequest: "error" });
});

beforeEach(async () => {
  await resetLedgerStore();
  resetSourcesStore();
});

afterEach(() => {
  server.resetHandlers();
});

afterAll(() => {
  server.close();
});
