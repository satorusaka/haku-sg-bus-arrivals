# The Singapore bus arrivals adapter. Build from the repository root:
#   docker build -f adapter/Dockerfile -t haku-sgbus:local .
FROM node:24-alpine
WORKDIR /app
ENV NODE_ENV=production PORT=8080 SGBUS_CACHE_DIR=/data
COPY package.json package-lock.json ./
RUN npm ci --omit=dev --no-audit --no-fund && npm cache clean --force
COPY adapter/ ./adapter/
RUN mkdir -p /data && chown node:node /data
USER node
VOLUME ["/data"]
EXPOSE 8080
HEALTHCHECK --interval=30s --timeout=3s CMD wget -qO- http://127.0.0.1:8080/health || exit 1
CMD ["node", "adapter/server.mjs"]
