FROM node:26.14.0-bookworm
WORKDIR /app
COPY infra/docker/relay-node.mjs /app/relay-node.mjs
EXPOSE 8787
CMD ["node", "/app/relay-node.mjs"]
