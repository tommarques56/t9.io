# T9 cloud Docker stack

```sh
cp infra/docker/.env.example infra/docker/.env
docker compose -f infra/docker/compose.yml --env-file infra/docker/.env up --build
```

- App gateway: http://127.0.0.1:8080
- Supabase API: http://127.0.0.1:54321
- Supabase Realtime: ws://127.0.0.1:54321/realtime/v1
- Self-hosted relay: http://127.0.0.1:8787
- Apply `infra/docker/supabase/hosted.sql` on a hosted Supabase project so accounts, threads, and messages sync through Realtime.

Firecracker sessions need a Linux KVM host:

```sh
docker compose -f infra/docker/compose.yml --profile kvm up t9-firecracker
```

On macOS the rest of the stack still runs; microVM start fails with `kvm_unavailable` instead of falling back to Docker.
