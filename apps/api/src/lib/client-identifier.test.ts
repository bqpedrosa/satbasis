import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import { createApp } from "../app";
import { env } from "../lib";
import {
  completedClientIds,
  createCapturedLogger,
} from "../test/captured-logger";

const PEER = "203.0.113.9";
const FORWARDED = "198.51.100.1";

const bindings = (remoteAddress: string, remotePort = 40000) => ({
  incoming: { socket: { remoteAddress, remotePort } },
});

const recordedIds = async (
  hops: number,
  requests: Array<{
    remoteAddress: string;
    remotePort?: number;
    forwarded?: string;
  }>,
): Promise<unknown[]> => {
  const captured = createCapturedLogger();
  const application = createApp({
    config: { ...env, TRUSTED_PROXY_HOPS: hops },
    appLogger: captured.logger,
  });

  for (const request of requests) {
    const headers =
      request.forwarded === undefined
        ? undefined
        : { "x-forwarded-for": request.forwarded };
    const res = await application.request(
      "/api/v1/health",
      { headers },
      bindings(request.remoteAddress, request.remotePort),
    );
    expect(res.status).toBe(200);
  }

  return completedClientIds(captured);
};

describe("deriveClientAddress", () => {
  it("ignores x-forwarded-for at zero hops", async () => {
    const ids = await recordedIds(0, [
      { remoteAddress: PEER, forwarded: "198.51.100.1" },
      { remoteAddress: PEER, forwarded: "198.51.100.2" },
      { remoteAddress: PEER },
    ]);

    expect(ids).toEqual([ids[0], ids[0], ids[0]]);
  });

  it("keeps one bucket across ephemeral source ports", async () => {
    const ids = await recordedIds(0, [
      { remoteAddress: PEER, remotePort: 40001 },
      { remoteAddress: PEER, remotePort: 40002 },
    ]);

    expect(ids).toEqual([ids[0], ids[0]]);
  });

  it("uses the Nth entry from the right of x-forwarded-for rather than the peer", async () => {
    const forwarded = await recordedIds(2, [
      {
        remoteAddress: "10.0.0.1",
        forwarded: "203.0.113.7, 10.0.0.9, 10.0.0.10",
      },
      {
        remoteAddress: "10.0.0.2",
        forwarded: "9.9.9.9, 10.0.0.9, 10.0.0.10",
      },
    ]);
    const peerOnly = await recordedIds(2, [{ remoteAddress: "10.0.0.1" }]);

    expect(forwarded).toEqual([forwarded[0], forwarded[0]]);
    expect(forwarded[0]).not.toBe(peerOnly[0]);
  });

  it("uses the forwarded entry at one hop", async () => {
    const forwarded = await recordedIds(1, [
      { remoteAddress: "10.0.0.1", forwarded: "198.51.100.1" },
    ]);
    const peerOnly = await recordedIds(1, [{ remoteAddress: "10.0.0.1" }]);

    expect(forwarded[0]).not.toBe(peerOnly[0]);
  });

  it("uses the leftmost entry when the header carries exactly the hop count", async () => {
    const forwarded = await recordedIds(2, [
      {
        remoteAddress: "10.0.0.1",
        forwarded: "198.51.100.1, 198.51.100.2",
      },
    ]);
    const peerOnly = await recordedIds(2, [{ remoteAddress: "10.0.0.1" }]);

    expect(forwarded[0]).not.toBe(peerOnly[0]);
  });

  it("trims each forwarded entry", async () => {
    const ids = await recordedIds(2, [
      {
        remoteAddress: "10.0.0.1",
        forwarded: "203.0.113.9,198.51.100.2,198.51.100.3",
      },
      {
        remoteAddress: "10.0.0.1",
        forwarded: "8.8.8.8 , 203.0.113.9 , 198.51.100.2,198.51.100.3",
      },
    ]);

    expect(ids).toEqual([ids[0], ids[0]]);
  });

  it("falls back to the peer address when the header has fewer entries than hops", async () => {
    const withHeader = await recordedIds(2, [
      { remoteAddress: PEER, forwarded: "198.51.100.1" },
    ]);
    const withoutHeader = await recordedIds(2, [{ remoteAddress: PEER }]);

    expect(withHeader).toEqual(withoutHeader);
  });

  it("falls back to the peer address when the trusted entry is empty", async () => {
    const emptyEntry = await recordedIds(2, [
      { remoteAddress: PEER, forwarded: ", 198.51.100.1" },
    ]);
    const withoutHeader = await recordedIds(2, [{ remoteAddress: PEER }]);

    expect(emptyEntry).toEqual(withoutHeader);
  });

  it("hashes with a per-process salt rather than the bare address", async () => {
    const [id] = await recordedIds(0, [{ remoteAddress: PEER }]);
    const unsalted = createHash("sha256").update(PEER).digest("hex");

    expect(id).toMatch(/^[0-9a-f]{64}$/);
    expect(id).not.toBe(unsalted);
    expect(id).not.toBe(createHash("sha256").update(FORWARDED).digest("hex"));
  });

  it("serves a request that arrives without a connection binding", async () => {
    const captured = createCapturedLogger();
    const application = createApp({ appLogger: captured.logger });

    const res = await application.request("/api/v1/health", {
      headers: { "x-forwarded-for": FORWARDED },
    });

    expect(res.status).toBe(200);
    const [id] = completedClientIds(captured);
    expect(id).toMatch(/^[0-9a-f]{64}$/);
    expect(id).not.toBe(createHash("sha256").update(FORWARDED).digest("hex"));
  });
});
