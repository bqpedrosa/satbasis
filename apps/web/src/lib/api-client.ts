import type { ApiResponse, AppType } from "@satbasis/api";
import { hc } from "hono/client";

export const apiClient = hc<AppType>("");

export class ApiError extends Error {
  constructor(
    public status: number,
    public code: string,
    message: string,
    public details?: unknown,
  ) {
    super(message);
    this.name = "ApiError";
  }
}

export async function unwrapApi<T>(
  request: Promise<{
    ok: boolean;
    status: number;
    json: () => Promise<ApiResponse<T>>;
  }>,
): Promise<T> {
  const res = await request;
  const payload = await res.json();

  if (!res.ok || !payload.success) {
    const error = payload.success ? undefined : payload.error;

    throw new ApiError(
      res.status,
      error?.code ?? "UNKNOWN_ERROR",
      error?.message ?? "An unexpected API error occurred",
      error?.details,
    );
  }

  return payload.data;
}
