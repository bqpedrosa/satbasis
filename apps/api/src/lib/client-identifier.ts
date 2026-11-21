import { createHash, randomBytes } from "node:crypto";
import { getConnInfo } from "@hono/node-server/conninfo";
import type { Context } from "hono";
import { createMiddleware } from "hono/factory";
import type { AppVariables } from "./types";

const CLIENT_IDENTIFIER_ALGORITHM = "sha256";
const CLIENT_IDENTIFIER_SALT = randomBytes(32);
const UNKNOWN_CLIENT_ADDRESS = "unknown";

export type ClientAddressInput = {
  xForwardedFor?: string | undefined;
  remoteAddress?: string | undefined;
  trustedProxyHops: number;
};

const normalise = (value: string | undefined): string | undefined => {
  const trimmed = value?.trim();

  return trimmed ? trimmed : undefined;
};

export const deriveClientAddress = ({
  xForwardedFor,
  remoteAddress,
  trustedProxyHops,
}: ClientAddressInput): string => {
  const peer = normalise(remoteAddress) ?? UNKNOWN_CLIENT_ADDRESS;

  if (trustedProxyHops < 1) {
    return peer;
  }

  const forwarded = normalise(xForwardedFor);

  if (forwarded === undefined) {
    return peer;
  }

  const entries = forwarded.split(",").map((entry) => entry.trim());
  const index = entries.length - trustedProxyHops;

  if (index < 0) {
    return peer;
  }

  return normalise(entries[index]) ?? peer;
};

export const hashClientAddress = (address: string): string =>
  createHash(CLIENT_IDENTIFIER_ALGORITHM)
    .update(CLIENT_IDENTIFIER_SALT)
    .update(address)
    .digest("hex");

const readRemoteAddress = (c: Context): string | undefined => {
  try {
    return getConnInfo(c).remote.address;
  } catch {
    return undefined;
  }
};

export const createClientIdentifierMiddleware = ({
  trustedProxyHops,
}: {
  trustedProxyHops: number;
}) =>
  createMiddleware<{ Variables: AppVariables }>(async (c, next) => {
    const address = deriveClientAddress({
      xForwardedFor: c.req.header("x-forwarded-for"),
      remoteAddress: readRemoteAddress(c),
      trustedProxyHops,
    });

    c.set("clientId", hashClientAddress(address));

    await next();
  });
