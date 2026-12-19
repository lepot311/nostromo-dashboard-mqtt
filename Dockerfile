# syntax=docker/dockerfile:1

# 1. Build the React frontend into static files.
FROM node:22-bookworm-slim AS web
WORKDIR /app/web
COPY web/package*.json ./
RUN npm install --no-audit --no-fund
COPY web/ ./
RUN npm run build

# 2. Build the server. better-sqlite3 may need to compile, so build tools live only in this stage.
FROM node:22-bookworm-slim AS server
RUN apt-get update \
 && apt-get install -y --no-install-recommends python3 make g++ \
 && rm -rf /var/lib/apt/lists/*
WORKDIR /app/server
COPY server/package*.json ./
RUN npm install --no-audit --no-fund
COPY server/ ./
RUN npm run build \
 && npm prune --omit=dev

# 3. Runtime image: server bundle, production node_modules, and the built frontend.
FROM node:22-bookworm-slim AS runtime
ENV NODE_ENV=production \
    PORT=8080 \
    DATA_DIR=/data \
    WEB_DIST=/app/web/dist
WORKDIR /app/server
COPY --from=server /app/server/dist ./dist
COPY --from=server /app/server/node_modules ./node_modules
COPY --from=server /app/server/package.json ./package.json
COPY --from=web /app/web/dist /app/web/dist
RUN mkdir -p /data && chown node:node /data
COPY server/docker-entrypoint.sh /usr/local/bin/docker-entrypoint.sh
VOLUME ["/data"]
EXPOSE 8080
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s \
  CMD node -e "fetch('http://127.0.0.1:' + process.env.PORT + '/api/state').then(r => process.exit(r.ok ? 0 : 1)).catch(() => process.exit(1))"
ENTRYPOINT ["docker-entrypoint.sh"]
CMD ["node", "dist/index.js"]
