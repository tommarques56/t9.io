FROM node:26.14.0-bookworm

RUN apt-get update && apt-get install -y --no-install-recommends git ca-certificates python3 make g++ && rm -rf /var/lib/apt/lists/*
WORKDIR /app
RUN npm install -g pnpm@12.26.0
COPY . .
RUN pnpm install --filter t9... --frozen-lockfile=false
WORKDIR /app/apps/server
ENV T9IO_HOME=/data/userdata
ENV T9_CLOUD_WORKSPACES_DIR=/data/cloud-workspaces
EXPOSE 3773
CMD ["node", "src/bin.ts", "serve", "--host", "0.0.0.0", "--port", "3773", "--no-browser"]
