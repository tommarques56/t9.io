import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as NodeNet from "node:net";

import * as AccountSession from "../account/AccountSession.ts";
import * as BillingService from "../billing/BillingService.ts";
import * as ServerConfig from "../config.ts";

export class SelfHostedTunnel extends Context.Service<
  SelfHostedTunnel,
  {
    readonly start: Effect.Effect<void>;
  }
>()("t9/cloud/SelfHostedTunnel") {}

const relayTarget = () => {
  const relayUrl =
    process.env.T9_SELF_HOSTED_RELAY_URL?.trim() || process.env.T9IO_RELAY_URL?.trim();
  if (!relayUrl) return null;
  const url = new URL(relayUrl.includes("://") ? relayUrl : `tcp://${relayUrl}`);
  return {
    host: url.hostname,
    port: Number(process.env.T9_SELF_HOSTED_RELAY_TUNNEL_PORT || 8788),
  };
};

const localPort = () => Number(process.env.T9_PORT || 3773);

const pipeSockets = (left: NodeNet.Socket, right: NodeNet.Socket) => {
  left.pipe(right);
  right.pipe(left);
  const close = () => {
    left.destroy();
    right.destroy();
  };
  left.on("error", close);
  right.on("error", close);
  left.on("close", close);
  right.on("close", close);
};

const openDataChannel = (target: { host: string; port: number }, id: string, port: number) => {
  const remote = NodeNet.connect({ host: target.host, port: target.port }, () => {
    remote.write(`${JSON.stringify({ type: "t9.tunnel.data", id })}\n`);
    const local = NodeNet.connect({ host: "127.0.0.1", port }, () => {
      pipeSockets(remote, local);
    });
    local.on("error", () => remote.destroy());
  });
  remote.on("error", () => remote.destroy());
};

const connectControl = (
  target: { host: string; port: number },
  environmentHint: string,
  port: number,
) =>
  new Promise<NodeNet.Socket>((resolve, reject) => {
    const socket = NodeNet.connect({ host: target.host, port: target.port }, () => {
      socket.write(
        `${JSON.stringify({
          type: "t9.tunnel.hello",
          environmentHint,
          localPort: String(port),
        })}\n`,
      );
    });
    let buffer = "";
    const onData = (chunk: Buffer) => {
      buffer += chunk.toString("utf8");
      const newline = buffer.indexOf("\n");
      if (newline < 0) return;
      const line = buffer.slice(0, newline);
      buffer = buffer.slice(newline + 1);
      try {
        const message = JSON.parse(line) as { type?: string };
        if (message.type === "t9.tunnel.ready") {
          socket.off("data", onData);
          const handleControl = (next: string) => {
            buffer += next;
            let index = buffer.indexOf("\n");
            while (index >= 0) {
              const payload = buffer.slice(0, index);
              buffer = buffer.slice(index + 1);
              try {
                const open = JSON.parse(payload) as { type?: string; id?: string };
                if (open.type === "t9.tunnel.open" && open.id) {
                  openDataChannel(target, open.id, port);
                }
              } catch {
                // Ignore malformed control frames and keep the tunnel alive.
              }
              index = buffer.indexOf("\n");
            }
          };
          socket.on("data", (next) => handleControl(next.toString("utf8")));
          if (buffer.length > 0) handleControl("");
          resolve(socket);
        }
      } catch (cause) {
        reject(cause);
      }
    };
    socket.on("data", onData);
    socket.on("error", reject);
  });

const make = Effect.gen(function* () {
  const config = yield* ServerConfig.ServerConfig;
  const accounts = yield* AccountSession.AccountSession;
  const billing = yield* BillingService.BillingService;

  const runForever = Effect.promise(async () => {
    const target = relayTarget();
    if (!target) return;
    const port = localPort();
    while (true) {
      try {
        const account = await Effect.runPromise(accounts.current);
        if (account !== null) {
          await Effect.runPromise(billing.consume("tunnel_minutes", 1).pipe(Effect.ignore));
        }
        const socket = await connectControl(target, config.baseDir, port);
        await new Promise<void>((resolve) => {
          socket.on("close", () => resolve());
          socket.on("error", () => resolve());
        });
      } catch {
        // Retry until the relay accepts the outbound tunnel.
      }
      await new Promise((resolve) => setTimeout(resolve, 5_000));
    }
  });

  return SelfHostedTunnel.of({
    start: Effect.gen(function* () {
      if (!process.env.T9_SELF_HOSTED_RELAY_URL?.trim() && !process.env.T9IO_SELF_HOSTED_TUNNEL) {
        return;
      }
      yield* runForever;
    }),
  });
});

export const layer = Layer.effect(SelfHostedTunnel, make);
