import { createServer, request } from "node:http";

const PROXY_HOST = "0.0.0.0";
const PROXY_PORT = 8080;
const WEB_HOST = "127.0.0.1";
const WEB_PORT = 3000;
const RELAY_HOST = "127.0.0.1";
const RELAY_PORT = 4000;

const isRelayPath = (url) =>
  url === "/api" || url.startsWith("/api/") || url.startsWith("/api?");

const appendForwardedFor = (existing, address) => {
  if (Array.isArray(existing)) {
    const joined = existing.join(", ").trim();

    return joined === "" ? address : `${joined}, ${address}`;
  }

  if (typeof existing === "string" && existing.trim() !== "") {
    return `${existing}, ${address}`;
  }

  return address;
};

const server = createServer((incoming, outgoing) => {
  const path = incoming.url ?? "/";
  const address = incoming.socket.remoteAddress ?? "";
  const target = isRelayPath(path)
    ? { host: RELAY_HOST, port: RELAY_PORT }
    : { host: WEB_HOST, port: WEB_PORT };
  const headers = {
    ...incoming.headers,
    "x-forwarded-for": appendForwardedFor(
      incoming.headers["x-forwarded-for"],
      address,
    ),
  };

  const forwarded = request(
    {
      host: target.host,
      port: target.port,
      method: incoming.method,
      path,
      headers,
    },
    (upstream) => {
      outgoing.writeHead(upstream.statusCode ?? 502, upstream.headers);
      upstream.pipe(outgoing);
    },
  );

  forwarded.on("error", () => {
    if (!outgoing.headersSent) {
      outgoing.writeHead(502, { "content-type": "text/plain" });
    }

    outgoing.end("Bad Gateway");
  });

  incoming.pipe(forwarded);
});

server.listen(PROXY_PORT, PROXY_HOST, () => {
  process.stdout.write(`proxy listening on ${PROXY_HOST}:${PROXY_PORT}\n`);
});
