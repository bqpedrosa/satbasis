import type { z } from "zod";

export type UpstreamFailure =
  | { reason: "request"; status: number; url: string }
  | { reason: "invalid-payload"; url: string; error: z.ZodError };

export type UpstreamResult<T> =
  | { ok: true; data: T }
  | { ok: false; failure: UpstreamFailure };

export const requestUpstreamJson = async <T>(
  schema: z.ZodType<T>,
  url: string,
  signal?: AbortSignal,
): Promise<UpstreamResult<T>> => {
  const response = await fetch(url, { signal });

  if (!response.ok) {
    return {
      ok: false,
      failure: { reason: "request", status: response.status, url },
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
