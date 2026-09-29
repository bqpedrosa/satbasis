import { afterAll, afterEach, beforeAll } from "vitest";
import { resetLedgerStore } from "./ledger-store";
import { server } from "./server";

beforeAll(() => {
  server.listen({ onUnhandledRequest: "error" });
});

afterEach(() => {
  server.resetHandlers();
  resetLedgerStore();
});

afterAll(() => {
  server.close();
});
