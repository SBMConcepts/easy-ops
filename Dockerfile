# syntax=docker/dockerfile:1

# 1. Frontend build (typecheck + Vite bundle)
FROM node:24-slim AS frontend-build
WORKDIR /app

COPY package.json package-lock.json ./
RUN --mount=type=cache,id=easyops-npm,target=/root/.npm \
    npm ci --no-audit --no-fund

COPY . .
RUN npx tsc --noEmit && npx vite build

# 2. Backend / API build (authoritative server TS config)
FROM node:24-slim AS backend-build
WORKDIR /app

COPY package.json package-lock.json ./
RUN --mount=type=cache,id=easyops-npm,target=/root/.npm \
    npm ci --no-audit --no-fund

COPY tsconfig.server.json ./
COPY server ./server
RUN npx tsc -p tsconfig.server.json

# 3. Minimal production runtime (Express + built static assets)
FROM node:24-slim AS runtime
WORKDIR /app
ENV NODE_ENV=production
ENV PORT=3000

RUN apt-get update \
    && apt-get install -y --no-install-recommends dumb-init \
    && rm -rf /var/lib/apt/lists/*

COPY package.json package-lock.json ./
RUN --mount=type=cache,id=easyops-npm,target=/root/.npm \
    npm ci --omit=dev --no-audit --no-fund

COPY --from=backend-build --chown=node:node /app/dist-server ./server
COPY --from=frontend-build --chown=node:node /app/dist ./public

USER node
EXPOSE 3000
ENTRYPOINT ["dumb-init", "--"]
CMD ["node", "server/index.js"]