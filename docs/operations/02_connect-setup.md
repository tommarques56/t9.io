# T9 Connect setup

Deployment and client configuration for T9 Connect. See [T9 Connect](../internals/06_t9-connect.md) for trust boundaries and [infra/relay/README.md](../../infra/relay/README.md#deployment) for relay provisioning.

## Public application configuration

T9 Connect is disabled in a fresh clone. Copy `.env.example` to `.env` for production, or set these public identifiers in `.env` / `.env.local` (process env > `.env.local` > `.env`):

```dotenv
T9IO_SUPABASE_URL=<supabase project url>
T9IO_SUPABASE_ANON_KEY=<publishable anon key>
T9IO_RELAY_URL=https://relay.example.com
```

Local Docker may use `http://127.0.0.1` for both the Supabase URL and the relay URL. Never put the Supabase `service_role` key in client or bundled-server config. Client and bundled-server builds embed the public URL and anon key at build time; EAS preview/production environments need the same values plus the relay URL.

Login is optional. Guests can use the app locally. An account is required only for paid infrastructure: cloud folders, Drive/iCloud/Dropbox, Firecracker, tunnel, public T9 Connect, and hosted models.

## Supabase Auth setup

Enable email and password sign-in in the Supabase project. Clients read the session access token and send it to the relay as a Bearer token. The relay verifies that JWT with HS256 using `SUPABASE_JWT_SECRET` or `T9_SUPABASE_JWT_SECRET`. The token `sub` claim is the user id. A signed-in phone can also exchange that token at `/api/auth/account-session` for an environment session when the desktop has bound the same account. Pairing remains available for machines that are not on the account.

### CLI sign-in

`t9 connect login` opens the hosted app. After email and password sign-in, the app redirects to `http://127.0.0.1:34338/callback` with the Supabase access and refresh tokens. The CLI refreshes with `POST <supabase url>/auth/v1/token?grant_type=refresh_token`.

### Account deletion webhook

Point a Supabase Database webhook for `DELETE` on `auth.users`, or an Auth hook, at `https://<relay domain>/v1/webhooks/supabase`. Send the shared secret as `Authorization: Bearer <secret>` or `x-webhook-secret`. Set `SUPABASE_WEBHOOK_SECRET` on the relay. `/v1/webhooks/clerk` remains as an alias for the same handler. Deleting a user then records the deletion, and the relay's five-minute cron tears down their managed tunnels and deletes their relay rows, retrying until a pass succeeds after the user's relay tokens have expired. Each deletion is a row in `relay_account_deletions`: pending while `completed_at` is null (`attempts` climbing means it keeps failing), then kept as the record of which account was deleted and when. Before restoring the relay database from a backup, export `relay_account_deletions`: the backup may predate some requests. After the restore, insert the exported rows that are missing, then set `completed_at` back to null on every row so the restored data is deleted again. Without the secret the route answers 404.

Each deletion whose event carries the user's email address gets a notice once it completes, saying the account's data will be gone within 30 days. The address is kept in `notify_email` only until then. The relay sends through Cloudflare Email Sending from `noreply@mail.<RELAY_API_ZONE_NAME>`. The `prod` stage creates that sending subdomain, and every other stage sends from it, so those stages can send only after `prod` has deployed it. A notice that keeps failing is retried on each sweep and given up after a day; `notify_email` is cleared either way.

## Cloudflare deploy

If Cloudflare credentials are missing, do not invent them. Copy `infra/relay/.env.example` to `infra/relay/.env` and set:

```dotenv
RELAY_API_ZONE_NAME=<your cloudflare zone>
RELAY_TUNNEL_ZONE_NAME=<tunnel zone>
SUPABASE_JWT_SECRET=<jwt secret from the Supabase project>
CLOUDFLARE_API_TOKEN=<token with Workers, DNS, and Queues>
CLOUDFLARE_ACCOUNT_ID=<account id>
```

Then deploy:

```sh
vp run --filter t9io-relay deploy -- --stage prod
```

Clients need `T9IO_RELAY_URL`, `T9IO_SUPABASE_URL`, and `T9IO_SUPABASE_ANON_KEY` after the relay URL is known.

## Android FCM push setup

The relay sends Android push notifications directly via FCM HTTP v1 (no Expo Push account required):

1. Register each Android package (`com.t9io.t9io.{dev,preview}` / `com.t9io.t9io`) in Firebase and download `google-services.json`.
2. Pass `T9IO_ANDROID_GOOGLE_SERVICES_FILE=/abs/path/google-services.json` when prebuilding/building locally or as an EAS file variable (available to fingerprint generation as well).
3. Enable the FCM API and store the Firebase service-account JSON only in the relay's `FCM_SERVICE_ACCOUNT` secret (never in EAS app env or the repo). Set `APNS_ENABLED=false` for an Android-only relay stage.
4. For local smoke/watch verification without deploying a relay, use `vp run push:android:smoke` and `vp run push:android:watch` from `infra/relay`.
