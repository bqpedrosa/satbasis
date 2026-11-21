import { type NextRequest, NextResponse } from "next/server";
import {
  buildContentSecurityPolicy,
  CSP_NONCE_HEADER,
  type CspEnvironment,
  env,
  resolveCspApiOrigin,
  SECURITY_HEADERS,
} from "@/lib";

export const config = {
  matcher: "/((?!_next/static|_next/image|favicon.ico|.*\\..*).*)",
};

export const proxy = (request: NextRequest): NextResponse => {
  const nonce = Buffer.from(crypto.randomUUID()).toString("base64");
  const apiOrigin = resolveCspApiOrigin(
    env.NEXT_PUBLIC_API_URL,
    request.nextUrl.origin,
  );
  const environment: CspEnvironment =
    env.NODE_ENV === "development" ? "development" : "production";
  const policy = buildContentSecurityPolicy({ nonce, apiOrigin, environment });
  const requestHeaders = new Headers(request.headers);

  requestHeaders.set(CSP_NONCE_HEADER, nonce);
  requestHeaders.set("content-security-policy", policy);

  const response = NextResponse.next({ request: { headers: requestHeaders } });

  response.headers.set("content-security-policy", policy);

  for (const [name, value] of Object.entries(SECURITY_HEADERS)) {
    response.headers.set(name, value);
  }

  return response;
};
