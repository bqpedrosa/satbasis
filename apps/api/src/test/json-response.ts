import { expect } from "vitest";
import type { ApiResponse } from "../lib";

export const jsonResponse = (payload: unknown, status = 200): Response =>
  new Response(JSON.stringify(payload), {
    status,
    headers: { "content-type": "application/json" },
  });

export const asApiResponse = <T>(json: unknown): ApiResponse<T> =>
  json as ApiResponse<T>;

export const expectSuccess = async <T>(res: Response): Promise<T> => {
  const body = asApiResponse<T>(await res.json());
  expect(body.success).toBe(true);
  if (!body.success) throw new Error("expected success response");
  return body.data;
};

export const expectError = async (res: Response) => {
  const body = asApiResponse<never>(await res.json());
  expect(body.success).toBe(false);
  if (body.success) throw new Error("expected error response");
  return body.error;
};
