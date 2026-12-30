import { afterEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";
import { jsonResponse } from "../test/json-response";
import { stubRejectedFetch } from "../test/transport-failure";
import { requestUpstreamJson } from "./upstream";

const schema = z.object({ value: z.number() });
const URL = "https://upstream.test/data";

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("requestUpstreamJson", () => {
  it("returns the parsed payload when the response is valid", async () => {
    const fetchMock = vi.fn(async () => jsonResponse({ value: 42 }));
    vi.stubGlobal("fetch", fetchMock);

    const result = await requestUpstreamJson(schema, URL);

    expect(result).toEqual({ ok: true, data: { value: 42 } });
    expect(fetchMock).toHaveBeenCalledWith(URL, expect.anything());
  });

  it("forwards the abort signal", async () => {
    const fetchMock = vi.fn(async () => jsonResponse({ value: 1 }));
    vi.stubGlobal("fetch", fetchMock);
    const controller = new AbortController();

    await requestUpstreamJson(schema, URL, controller.signal);

    expect(fetchMock).toHaveBeenCalledWith(URL, {
      signal: controller.signal,
      redirect: "manual",
    });
  });

  it("refuses an upstream redirect and reports its status", async () => {
    const fetchMock = vi.fn(
      async (_input: string, _init?: RequestInit) =>
        new Response(null, {
          status: 302,
          headers: { location: "https://upstream.test/moved" },
        }),
    );
    vi.stubGlobal("fetch", fetchMock);

    const result = await requestUpstreamJson(schema, URL);

    expect(result).toEqual({
      ok: false,
      failure: { reason: "request", status: 302, url: URL, retryAfterMs: null },
    });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock.mock.calls[0]?.[1]).toMatchObject({
      redirect: "manual",
    });
  });

  it("reports a request failure with the upstream status", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => jsonResponse({}, 503)),
    );

    const result = await requestUpstreamJson(schema, URL);

    expect(result).toEqual({
      ok: false,
      failure: { reason: "request", status: 503, url: URL, retryAfterMs: null },
    });
  });

  it("reads a delta-seconds Retry-After as milliseconds", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(
        async () =>
          new Response("429 Too Many Requests", {
            status: 429,
            headers: { "retry-after": "3" },
          }),
      ),
    );

    expect(await requestUpstreamJson(schema, URL)).toEqual({
      ok: false,
      failure: {
        reason: "request",
        status: 429,
        url: URL,
        retryAfterMs: 3_000,
      },
    });
  });

  it.each([
    ["an HTTP-date", "Wed, 21 Oct 2015 07:28:00 GMT"],
    ["a negative number", "-1"],
    ["an empty value", ""],
  ])("reports %s as an unreadable wait", async (_label, header) => {
    vi.stubGlobal(
      "fetch",
      vi.fn(
        async () =>
          new Response("429 Too Many Requests", {
            status: 429,
            headers: { "retry-after": header },
          }),
      ),
    );

    const result = await requestUpstreamJson(schema, URL);

    expect(result.ok).toBe(false);

    if (result.ok || result.failure.reason !== "request") {
      throw new Error("expected a request failure");
    }

    expect(result.failure.retryAfterMs).toBeNull();
  });

  it("reports an invalid payload with the parse error", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => jsonResponse({ value: "nope" })),
    );

    const result = await requestUpstreamJson(schema, URL);

    expect(result.ok).toBe(false);
    if (result.ok) {
      throw new Error("expected a failed result");
    }
    if (result.failure.reason !== "invalid-payload") {
      throw new Error("expected an invalid-payload failure");
    }
    expect(result.failure.url).toBe(URL);
    expect(result.failure.error.issues).toHaveLength(1);
  });

  it("reports a rejected request as unreachable", async () => {
    stubRejectedFetch();

    const result = await requestUpstreamJson(schema, URL);

    expect(result).toEqual({
      ok: false,
      failure: { reason: "unreachable", url: URL },
    });
  });

  it("rethrows the rejection when the caller's signal aborted", async () => {
    const rejection = new DOMException(
      "The operation was aborted.",
      "AbortError",
    );
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => {
        throw rejection;
      }),
    );
    const controller = new AbortController();
    controller.abort();

    await expect(
      requestUpstreamJson(schema, URL, controller.signal),
    ).rejects.toBe(rejection);
  });
});
