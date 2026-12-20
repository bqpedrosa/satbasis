import { STRIKE_API_ORIGIN } from "./strike-api";

export type CspEnvironment = "development" | "production";

export const CSP_NONCE_HEADER = "x-nonce";

export const SECURITY_HEADERS = {
  "x-content-type-options": "nosniff",
  "referrer-policy": "strict-origin-when-cross-origin",
  "permissions-policy":
    "camera=(), microphone=(), geolocation=(), payment=(), usb=()",
} as const;

export type CspOptions = {
  nonce: string;
  environment: CspEnvironment;
};

export const buildContentSecurityPolicy = ({
  nonce,
  environment,
}: Readonly<CspOptions>): string => {
  const scriptSources = ["'self'", `'nonce-${nonce}'`, "'strict-dynamic'"];

  if (environment === "development") {
    scriptSources.push("'unsafe-eval'");
  }

  const connectSources = ["'self'", STRIKE_API_ORIGIN];

  return [
    "default-src 'self'",
    `script-src ${scriptSources.join(" ")}`,
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self'",
    "font-src 'self'",
    `connect-src ${connectSources.join(" ")}`,
    "worker-src 'self'",
    "object-src 'none'",
    "base-uri 'none'",
    "frame-ancestors 'none'",
    "form-action 'self'",
  ].join("; ");
};
