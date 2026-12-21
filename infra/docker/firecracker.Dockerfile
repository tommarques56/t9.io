FROM node:26.14.0-bookworm
RUN apt-get update && apt-get install -y --no-install-recommends ca-certificates curl iproute2 iptables && rm -rf /var/lib/apt/lists/*
COPY infra/docker/firecracker-orchestrator.mjs /usr/local/bin/firecracker-orchestrator.mjs
CMD ["node", "/usr/local/bin/firecracker-orchestrator.mjs"]
