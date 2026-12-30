import { vi } from "vitest";
import { jsonResponse } from "./json-response";

export const stubUpstreams = () => {
  const fetchMock = vi.fn(async (input: string) => {
    const url = String(input);

    if (url.includes("historical-price")) {
      return jsonResponse({ prices: [{ time: 1, USD: 100 }] });
    }

    if (url.includes("/api/v1/prices")) {
      return jsonResponse({ time: 2, USD: 110 });
    }

    if (url.includes("frankfurter")) {
      return jsonResponse({ rates: { "2024-01-02": { USD: 1.1 } } });
    }

    return jsonResponse(800_000);
  });

  vi.stubGlobal("fetch", fetchMock);

  return fetchMock;
};
