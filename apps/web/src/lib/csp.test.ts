import { describe, expect, it } from "vitest";
import {
  buildContentSecurityPolicy,
  type CspEnvironment,
  SECURITY_HEADERS,
} from "./csp";

const directivesOf = (policy: string): Record<string, string[]> =>
  Object.fromEntries(
    policy
      .split("; ")
      .map((directive) => directive.split(" "))
      .map(([name, ...sources]) => [name, sources]),
  );

const build = ({
  nonce = "b3BhcXVlLW5vbmNl",
  environment = "production",
}: {
  nonce?: string;
  environment?: CspEnvironment;
} = {}): string => buildContentSecurityPolicy({ nonce, environment });

describe("buildContentSecurityPolicy", () => {
  it("ships every decided directive with its decided sources", () => {
    expect(directivesOf(build())).toEqual({
      "default-src": ["'self'"],
      "script-src": ["'self'", "'nonce-b3BhcXVlLW5vbmNl'", "'strict-dynamic'"],
      "style-src": ["'self'", "'unsafe-inline'"],
      "img-src": ["'self'"],
      "font-src": ["'self'"],
      "connect-src": ["'self'", "https://api.strike.me"],
      "worker-src": ["'self'"],
      "object-src": ["'none'"],
      "base-uri": ["'none'"],
      "frame-ancestors": ["'none'"],
      "form-action": ["'self'"],
    });
  });

  it("ships every decided response header with its decided value", () => {
    expect(SECURITY_HEADERS).toEqual({
      "x-content-type-options": "nosniff",
      "referrer-policy": "strict-origin-when-cross-origin",
      "permissions-policy":
        "camera=(), microphone=(), geolocation=(), payment=(), usb=()",
    });
  });

  it("names only 'self' and the issuer in connect-src, and no other origin", () => {
    expect(directivesOf(build())["connect-src"]).toEqual([
      "'self'",
      "https://api.strike.me",
    ]);
  });

  it.each(["production", "development"] as const)(
    "keeps the %s policy's connect-src same-origin-only",
    (environment) => {
      expect(directivesOf(build({ environment }))["connect-src"]).toEqual([
        "'self'",
        "https://api.strike.me",
      ]);
    },
  );

  it("keeps the production script-src free of unsafe tokens", () => {
    const scriptSources = directivesOf(build())["script-src"];

    expect(scriptSources).not.toContain("'unsafe-eval'");
    expect(scriptSources).not.toContain("'unsafe-inline'");
  });

  it("adds only 'unsafe-eval' to the development policy", () => {
    expect(build({ environment: "development" })).toBe(
      build().replace("'strict-dynamic'", "'strict-dynamic' 'unsafe-eval'"),
    );
  });

  it("returns the same policy for the same inputs", () => {
    expect(build({ nonce: "same" })).toBe(build({ nonce: "same" }));
  });
});
