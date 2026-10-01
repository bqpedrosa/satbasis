import { afterAll, afterEach, beforeAll } from "vitest";
import { resetSourcesStore } from "@/lib/sources-store";
import { resetLedgerStore } from "./ledger-store";
import "./register-local-data";
import { server } from "./server";

beforeAll(() => {
  server.listen({ onUnhandledRequest: "error" });
});

afterEach(() => {
  server.resetHandlers();
  resetLedgerStore();
  resetSourcesStore();
});

afterAll(() => {
  server.close();
});
