import { describe, expect, it } from "vitest";
import {
  buildContentSecurityPolicy,
  type CspEnvironment,
  resolveCspApiOrigin,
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
  apiOrigin = "http://localhost:3001",
  environment = "production",
}: {
  nonce?: string;
  apiOrigin?: string | null;
  environment?: CspEnvironment;
} = {}): string =>
  buildContentSecurityPolicy({ nonce, apiOrigin, environment });

describe("buildContentSecurityPolicy", () => {
  it("ships every decided directive with its decided sources", () => {
    expect(directivesOf(build())).toEqual({
      "default-src": ["'self'"],
      "script-src": ["'self'", "'nonce-b3BhcXVlLW5vbmNl'", "'strict-dynamic'"],
      "style-src": ["'self'", "'unsafe-inline'"],
      "img-src": ["'self'"],
      "font-src": ["'self'"],
      "connect-src": [
        "'self'",
        "https://api.strike.me",
        "http://localhost:3001",
      ],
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

  it("names the relay and the issuer in connect-src, and no other origin", () => {
    expect(directivesOf(build())["connect-src"]).toEqual([
      "'self'",
      "https://api.strike.me",
      "http://localhost:3001",
    ]);
  });

  it("keeps the issuer's origin when the relay is the app's own origin", () => {
    const apiOrigin = resolveCspApiOrigin(
      "http://localhost:3000/api/",
      "http://localhost:3000",
    );

    expect(apiOrigin).toBeNull();
    expect(directivesOf(build({ apiOrigin }))["connect-src"]).toEqual([
      "'self'",
      "https://api.strike.me",
    ]);
  });

  it("reduces a relay URL with a path to its origin", () => {
    expect(
      resolveCspApiOrigin("http://localhost:3001/", "http://localhost:3000"),
    ).toBe("http://localhost:3001");
  });

  it("keeps the production script-src free of unsafe tokens", () => {
    const scriptSources = directivesOf(build())["script-src"];

    expect(scriptSources).not.toContain("'unsafe-eval'");
    expect(scriptSources).not.toContain("'unsafe-inline'");
  });

  it("carries the issuer's origin in the development policy too", () => {
    expect(
      directivesOf(build({ environment: "development" }))["connect-src"],
    ).toContain("https://api.strike.me");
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
