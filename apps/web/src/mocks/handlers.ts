import { HttpResponse, http } from "msw";

export type MockHealthStatus = {
  status: string;
  service: string;
  timestamp: string;
  version: string;
};

export const MOCK_HEALTH: MockHealthStatus = {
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
