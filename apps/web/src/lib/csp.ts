export type CspEnvironment = "development" | "production";

export const CSP_NONCE_HEADER = "x-nonce";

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

  const connectSources = ["'self'"];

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
  ].join("; ");
};
