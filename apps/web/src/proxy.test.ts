import { NextRequest } from "next/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import { CSP_NONCE_HEADER } from "@/lib";
import { proxy } from "./proxy";

const nonceOf = (policy: string): string | null =>
  policy.match(/'nonce-([^']+)'/)?.[1] ?? null;

const policiesIn = (header: string): string[] =>
  header.match(/default-src\b/g) ?? [];

const request = (): NextRequest =>
  new NextRequest("http://localhost:3000/", {
    headers: { host: "localhost:3000" },
  });

const connectSrcOf = (policy: string): string =>
  policy
    .split("; ")
    .find((directive) => directive.startsWith("connect-src ")) ?? "";

const policyUnder = async (nodeEnv: string): Promise<string> => {
  vi.resetModules();
  vi.stubEnv("NODE_ENV", nodeEnv);

  const fresh = await import("./proxy");

  return fresh.proxy(request()).headers.get("content-security-policy") ?? "";
};

describe("proxy", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.resetModules();
  });

  it("answers with one policy header carrying this request's nonce", () => {
    const response = proxy(request());
    const policy = response.headers.get("content-security-policy") ?? "";
    const nonce = nonceOf(policy);

    expect(policiesIn(policy)).toHaveLength(1);
    expect(nonce).not.toBeNull();
    expect(policy).toContain(
      `script-src 'self' 'nonce-${nonce}' 'strict-dynamic'`,
    );
  });

  it("mints a fresh nonce per request", () => {
    const first = nonceOf(
      proxy(request()).headers.get("content-security-policy") ?? "",
    );
    const second = nonceOf(
      proxy(request()).headers.get("content-security-policy") ?? "",
    );

    expect(first).not.toBeNull();
    expect(first).not.toBe(second);
  });

  it("hands the same nonce and policy to the render", () => {
    const response = proxy(request());
    const policy = response.headers.get("content-security-policy") ?? "";
    const nonce = nonceOf(policy);

    expect(
      response.headers.get(`x-middleware-request-${CSP_NONCE_HEADER}`),
    ).toBe(nonce);
    expect(
      response.headers.get("x-middleware-request-content-security-policy"),
    ).toBe(policy);
  });

  it("answers with the document security headers", () => {
    const response = proxy(request());

    expect(response.headers.get("x-content-type-options")).toBe("nosniff");
    expect(response.headers.get("referrer-policy")).toBe(
      "strict-origin-when-cross-origin",
    );
    expect(response.headers.get("permissions-policy")).toBe(
      "camera=(), microphone=(), geolocation=(), payment=(), usb=()",
    );
  });

  it("selects the production policy when the build is not a development one", async () => {
    const policy = await policyUnder("production");

    expect(policy).not.toContain("'unsafe-eval'");
    expect(policy).toContain("script-src 'self'");
    expect(connectSrcOf(policy)).toBe(
      "connect-src 'self' https://api.strike.me",
    );
  });

  it("selects the development policy when the build is a development one", async () => {
    const policy = await policyUnder("development");

    expect(policy).toContain("'unsafe-eval'");
    expect(connectSrcOf(policy)).toBe(
      "connect-src 'self' https://api.strike.me",
    );
  });

  it("ignores a configured relay origin in connect-src", async () => {
    vi.stubEnv("NEXT_PUBLIC_API_URL", "http://relay.example:3001");
    const policy = await policyUnder("production");

    expect(connectSrcOf(policy)).toBe(
      "connect-src 'self' https://api.strike.me",
    );
  });
});
