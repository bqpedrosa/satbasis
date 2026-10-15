import { describe, expect, it } from "vitest";
import { app } from "./app";
import { expectError } from "./test/json-response";

const LEDGER_REQUESTS = [
  { method: "GET", path: "/api/v1/ledger/events" },
  { method: "POST", path: "/api/v1/ledger/events/evt_missing/pair" },
  { method: "DELETE", path: "/api/v1/ledger/events/evt_missing/pair" },
  {
    method: "PATCH",
    path: "/api/v1/ledger/events/evt_missing/classification",
  },
];

describe("removed ledger routes", () => {
  it.each(LEDGER_REQUESTS)(
    "returns a not found error envelope for $method $path",
    async ({ method, path }) => {
      const res = await app.request(path, { method });

      expect(res.status).toBe(404);
      expect((await expectError(res)).code).toBe("NOT_FOUND");
    },
  );
});
