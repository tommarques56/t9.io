# T9 Connect troubleshooting

A T9 Connect connection passes through four stages:

1. **This device** reaches T9 Connect over the internet.
2. **T9 Connect** verifies your sign-in and host link.
3. **The host's tunnel** (`cloudflared`) forwards the request to the host.
4. **T9.io on the host** answers.

When a connection fails, open **Settings → Environments**, select the environment, and choose **Details**—the first failed stage identifies the cause below. On the host itself, run `t9 connect status` or check **Settings → Sharing & access**.

## The host's tunnel is offline

T9 Connect could not reach the host's tunnel (host is asleep/offline, T9.io isn't running, or outbound port 7844 is blocked).

1. Confirm the host is awake and running T9.io.
2. Run `t9 connect status` on the host.
3. If the host was offline for 7+ days on an older version, start and update T9.io on the host to recreate its tunnel.

## Port 7844 is blocked on the host

`cloudflared` connects outbound to Cloudflare on **TCP and UDP port 7844** (normal web traffic still works when 7844 is blocked).

- **Tailscale exit node**: Run `tailscale set --exit-node=` on the host or allow outbound 7844 on the exit node.
- **Work VPN / firewall**: Allow outbound TCP/UDP 7844, or bypass T9 Connect by adding a direct Tailscale route ([Reach one machine several ways](./remote-access.md#reach-one-machine-several-ways)).

## The tunnel works, but T9.io does not answer

The tunnel is up, but T9.io didn't respond on `127.0.0.1` (crashed, starting up, port changed, or `T9IO_HOST` bound only a non-loopback IP).

Restart T9.io on the host (`t9 service restart` for a background service) and run `t9 connect status`.

## The T9 Connect address does not resolve or answer

The host's T9 Connect address failed DNS, TLS, connection, or timed out.

1. Confirm the host is online and run `t9 connect status`.
2. If only the host fails, check DNS/VPN/proxy (stale DNS caches clear in ~30 minutes).
3. If the address no longer points to this host, re-link it: toggle **T9 Connect** off and on in **Settings → Sharing & access**, or run `t9 connect link` and restart the server.

## This device can't reach T9 Connect

The issue is on the client device's network:

1. Check for captive portals or dead Wi-Fi.
2. Temporarily disable VPNs, firewalls, ad blockers, or DNS filters (on iPhone, test turning off Wi-Fi **Connectivity Assist**).
3. Try another network or add a direct Tailscale route ([Reach one machine several ways](./remote-access.md#reach-one-machine-several-ways)).

## Sign-in, account, or link problems

- **Different account**: Sign in to the same T9 Connect account on both sides (on host: `t9 connect logout && t9 connect`).
- **T9 Connect disabled on host**: Turn on **Settings → Sharing & access → T9 Connect** or run `t9 connect`.
- **Link not yet applied**: Restart T9.io on the host (`t9 service restart` or restart desktop app).
- **Expired session**: Sign out of T9 Connect and sign back in.
- **Waiting for device approval**: Approve the displayed code from an existing device or run `t9 auth connect-device approve <code>` on the host ([Approve new devices](./remote-access.md#approve-new-devices)).
- **Machine limit reached**: Deregister an unused host or [link a paid T9 Chat account](./remote-access.md#more-machines-with-t9-chat), then restart the host.

## The clock is off

T9 Connect uses short-lived signed proofs. Enable automatic date and time on both the host and client device, then retry.

## The host runs an older T9.io

Update T9.io on the host machine ([Updating T9.io](./updating.md)).

## T9 Connect returned an error

| Error                                            | Fix                                                                                                                           |
| ------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------- |
| `environment_link_limit_exceeded` / tunnel limit | Deregister an unused host or link a paid T9 Chat account, then restart the host.                                              |
| `auth_invalid` / `invalid_bearer`                | Run `t9 connect login` (or `t9 connect logout && t9 connect`), then restart the server.                                       |
| Expired or invalid link proof                    | Sync system clock, update T9.io, and restart.                                                                                 |
| HTTP 403 (unrecognized)                          | If device approval is on, update the client and approve it; otherwise check proxies/firewalls and save any Cloudflare Ray ID. |
| HTTP 408, 429, or 5xx                            | Temporary—wait a few minutes for automatic retry.                                                                             |

After fixing a permanent error, restart the host (`t9 service restart` or restart `t9 serve`). If T9.io stops when SSH disconnects, see [background-service troubleshooting](./background-service.md#troubleshooting).

## Report a problem

Open an issue on [GitHub](https://github.com/pingdotgg/t9io/issues) with:

- **Copy diagnostics** from the environment's **Details**
- Output of `t9 connect status` on the host
- Trace ID (if shown)
- `~/.t9/userdata/logs/relay-client.ndjson` (tunnel tokens are already stripped)
