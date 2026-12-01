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
  apiOrigin: string | null;
  environment: CspEnvironment;
};

export const resolveCspApiOrigin = (
  apiUrl: string,
  documentOrigin: string,
): string | null => {
  const { origin } = new URL(apiUrl);

  return origin === documentOrigin ? null : origin;
};

export const buildContentSecurityPolicy = ({
  nonce,
  apiOrigin,
  environment,
}: Readonly<CspOptions>): string => {
  const scriptSources = ["'self'", `'nonce-${nonce}'`, "'strict-dynamic'"];

  if (environment === "development") {
    scriptSources.push("'unsafe-eval'");
  }

  const connectSources = ["'self'", STRIKE_API_ORIGIN];

  if (apiOrigin !== null) {
    connectSources.push(apiOrigin);
  }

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
