import type { z } from "zod";

type UpstreamFailure =
  | {
      reason: "request";
      status: number;
      url: string;
      retryAfterMs: number | null;
    }
  | { reason: "unreachable"; url: string }
  | { reason: "invalid-payload"; url: string; error: z.ZodError };

export type UpstreamResult<T> =
  | { ok: true; data: T }
  | { ok: false; failure: UpstreamFailure };

const RETRY_AFTER_HEADER = "retry-after";
const MS_PER_SECOND = 1000;
const DELTA_SECONDS_PATTERN = /^\d+$/;

const readRetryAfterMs = (response: Response): number | null => {
  const value = response.headers.get(RETRY_AFTER_HEADER)?.trim();

  if (value === undefined || !DELTA_SECONDS_PATTERN.test(value)) {
    return null;
  }

  return Number.parseInt(value, 10) * MS_PER_SECOND;
};

export const requestUpstreamJson = async <T>(
  schema: z.ZodType<T>,
  url: string,
  signal?: AbortSignal,
): Promise<UpstreamResult<T>> => {
  let response: Response;

  try {
    response = await fetch(url, { signal, redirect: "manual" });
  } catch (error) {
    if (signal?.aborted) {
      throw error;
    }

    return { ok: false, failure: { reason: "unreachable", url } };
  }

  if (!response.ok) {
    return {
      ok: false,
      failure: {
        reason: "request",
        status: response.status,
        url,
        retryAfterMs: readRetryAfterMs(response),
      },
    };
  }

  const parsed = schema.safeParse(await response.json());

  if (!parsed.success) {
    return {
      ok: false,
      failure: { reason: "invalid-payload", url, error: parsed.error },
    };
  }

  return { ok: true, data: parsed.data };
};
