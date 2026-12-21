import * as NodeCrypto from "node:crypto";
import * as NodeHttp from "node:http";
import * as NodeNet from "node:net";

const port = Number(process.env.T9_RELAY_PORT || 8787);
const tunnelPort = Number(process.env.T9_RELAY_TUNNEL_PORT || 8788);
const proxyPort = Number(process.env.T9_RELAY_PROXY_PORT || 8789);
const jwtSecret = process.env.T9_SUPABASE_JWT_SECRET || "";
const upstream = process.env.T9_SERVER_UPSTREAM || "http://127.0.0.1:3773";
const publicHttpBase = process.env.T9_RELAY_PUBLIC_HTTP_URL || `http://127.0.0.1:${port}`;
const tunnels = new Map();
const pendingData = new Map();

const ignoreSocketError = (socket) => {
  socket.on("error", () => {
    socket.destroy();
  });
};

const verify = (header) => {
  if (!header?.startsWith("Bearer ")) return null;
  const token = header.slice(7);
  const parts = token.split(".");
  if (parts.length !== 3) return null;
  const expected = NodeCrypto.createHmac("sha256", jwtSecret)
    .update(`${parts[0]}.${parts[1]}`)
    .digest("base64url");
  if (expected !== parts[2]) return null;
  try {
    return JSON.parse(Buffer.from(parts[1], "base64url").toString("utf8"));
  } catch {
    return null;
  }
};

const requireAccount = (req, res) => {
  const account = verify(req.headers.authorization);
  if (!account?.sub) {
    res.writeHead(401, { "content-type": "application/json" });
    res.end(JSON.stringify({ error: "account_required" }));
    return null;
  }
  return account;
};

const environmentRecords = () =>
  [...tunnels.entries()].map(([id, tunnel]) => ({
    environmentId: id.replaceAll(/[^A-Za-z0-9._:-]/gu, "-").slice(0, 120) || "self-hosted",
    label: tunnel.hello?.environmentHint || id,
    endpoint: {
      httpBaseUrl: publicHttpBase,
      wsBaseUrl: publicHttpBase.replace(/^http/u, "ws"),
      providerKind: "t9_relay",
    },
    linkedAt: new Date(tunnel.connectedAt).toISOString(),
  }));

const corsHeaders = {
  "access-control-allow-origin": "*",
  "access-control-allow-headers": "authorization, content-type",
  "access-control-allow-methods": "GET,POST,OPTIONS",
};

const server = NodeHttp.createServer(async (req, res) => {
  if (req.method === "OPTIONS") {
    res.writeHead(204, corsHeaders);
    res.end();
    return;
  }
  const originalWriteHead = res.writeHead.bind(res);
  res.writeHead = (status, headers) =>
    originalWriteHead(status, { ...corsHeaders, ...(headers || {}) });
  if (req.url === "/health") {
    res.writeHead(200, { "content-type": "application/json" });
    res.end(JSON.stringify({ ok: true, tunnels: tunnels.size }));
    return;
  }
  if (req.url === "/v1/tunnels") {
    if (!requireAccount(req, res)) return;
    res.writeHead(200, { "content-type": "application/json" });
    res.end(
      JSON.stringify({
        tunnels: [...tunnels.entries()].map(([id, tunnel]) => ({
          id,
          environmentHint: tunnel.hello?.environmentHint ?? id,
          localPort: String(tunnel.hello?.localPort ?? "3773"),
          httpBaseUrl: publicHttpBase,
        })),
      }),
    );
    return;
  }
  if (req.url === "/v1/environments") {
    if (!requireAccount(req, res)) return;
    res.writeHead(200, { "content-type": "application/json" });
    res.end(JSON.stringify({ environments: environmentRecords() }));
    return;
  }
  const target = new URL(req.url || "/", upstream);
  const proxy = NodeHttp.request(
    target,
    { method: req.method, headers: { ...req.headers, host: target.host } },
    (up) => {
      res.writeHead(up.statusCode || 502, up.headers);
      up.pipe(res);
    },
  );
  proxy.on("error", () => {
    res.writeHead(502);
    res.end("upstream unavailable");
  });
  req.pipe(proxy);
});

server.on("upgrade", (req, socket, head) => {
  ignoreSocketError(socket);
  const target = new URL(upstream);
  const proxy = NodeHttp.request({
    hostname: target.hostname,
    port: target.port,
    path: req.url,
    method: "GET",
    headers: req.headers,
  });
  proxy.on("upgrade", (up, upSocket, upHead) => {
    ignoreSocketError(upSocket);
    socket.write(
      `HTTP/1.1 101 Switching Protocols\r\n` +
        Object.entries(up.headers)
          .map(([key, value]) => `${key}: ${value}`)
          .join("\r\n") +
        "\r\n\r\n",
    );
    if (upHead.length) socket.write(upHead);
    upSocket.pipe(socket);
    socket.pipe(upSocket);
  });
  proxy.on("error", () => socket.destroy());
  proxy.end(head);
});

const readLine = (socket, onLine) => {
  let buffer = "";
  const onData = (chunk) => {
    buffer += chunk.toString("utf8");
    const newline = buffer.indexOf("\n");
    if (newline < 0) return;
    socket.off("data", onData);
    const line = buffer.slice(0, newline);
    const rest = buffer.slice(newline + 1);
    onLine(line, rest);
  };
  socket.on("data", onData);
};

const tunnelServer = NodeNet.createServer((socket) => {
  ignoreSocketError(socket);
  readLine(socket, (line, rest) => {
    try {
      const message = JSON.parse(line);
      if (message?.type === "t9.tunnel.hello") {
        const id = `${message.environmentHint || "env"}:${message.localPort || "3773"}`;
        tunnels.set(id, { socket, hello: message, connectedAt: Date.now() });
        socket.write(`${JSON.stringify({ type: "t9.tunnel.ready", id })}\n`);
        socket.on("close", () => {
          for (const [key, tunnel] of tunnels) {
            if (tunnel.socket === socket) tunnels.delete(key);
          }
        });
        return;
      }
      if (message?.type === "t9.tunnel.data" && message.id) {
        const pending = pendingData.get(message.id);
        pendingData.delete(message.id);
        if (!pending) {
          socket.destroy();
          return;
        }
        ignoreSocketError(pending.client);
        if (rest) pending.client.write(rest);
        socket.pipe(pending.client);
        pending.client.pipe(socket);
        pending.client.on("close", () => socket.destroy());
        socket.on("close", () => pending.client.destroy());
        pending.resolve();
        return;
      }
      socket.destroy();
    } catch {
      socket.destroy();
    }
  });
});

const activeControl = () => {
  for (const tunnel of tunnels.values()) {
    if (!tunnel.socket.destroyed) return tunnel;
  }
  return null;
};

const proxyServer = NodeNet.createServer((client) => {
  ignoreSocketError(client);
  const tunnel = activeControl();
  if (!tunnel) {
    const fallback = new URL(upstream);
    const local = NodeNet.connect(
      { host: fallback.hostname, port: Number(fallback.port || 3773) },
      () => {
        client.pipe(local);
        local.pipe(client);
      },
    );
    ignoreSocketError(local);
    local.on("error", () => client.destroy());
    client.on("error", () => local.destroy());
    return;
  }
  const id = NodeCrypto.randomUUID();
  pendingData.set(id, {
    client,
    resolve: () => undefined,
  });
  tunnel.socket.write(`${JSON.stringify({ type: "t9.tunnel.open", id })}\n`);
  setTimeout(() => {
    if (pendingData.has(id)) {
      pendingData.delete(id);
      client.destroy();
    }
  }, 10_000);
});

server.listen(port, "0.0.0.0", () => {
  console.log(`t9-relay listening on ${port}`);
});
tunnelServer.listen(tunnelPort, "0.0.0.0", () => {
  console.log(`t9-relay tunnel listening on ${tunnelPort}`);
});
proxyServer.listen(proxyPort, "0.0.0.0", () => {
  console.log(`t9-relay proxy listening on ${proxyPort}`);
});
