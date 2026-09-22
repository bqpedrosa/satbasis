import type { HealthResponse } from "@zk-sats/api";
import { HttpResponse, http } from "msw";

export const MOCK_HEALTH: HealthResponse = {
  status: "ok",
  service: "zk-sats-api (mock)",
  timestamp: "2024-01-01T00:00:00.000Z",
  version: "0.1.0",
};

export const handlers = [
  http.get("*/api/v1/health", () => {
    return HttpResponse.json({
      success: true,
      data: MOCK_HEALTH,
    });
  }),
];
