# syntax=docker/dockerfile:1

# Build frontend assets after type-checking.
FROM node:24 AS frontend-build
WORKDIR /app

COPY package.json package-lock.json ./
RUN --mount=type=cache,id=easyops-frontend-npm,target=/root/.npm npm ci --no-audit --no-fund

COPY . .
RUN npx tsc -b && npx vite build

# Compile the API separately so its TypeScript configuration remains authoritative.
FROM node:24 AS backend-build
WORKDIR /app

COPY package.json package-lock.json ./
RUN --mount=type=cache,id=easyops-backend-npm,target=/root/.npm npm ci --no-audit --no-fund

COPY server ./server
RUN npm run build:server

# Minimal production runtime with only production dependencies.
FROM node:24-slim AS runtime
WORKDIR /app
ENV NODE_ENV=production

RUN apt-get update \
    && apt-get install -y --no-install-recommends dumb-init \
    && rm -rf /var/lib/apt/lists/*

COPY package.json package-lock.json ./
RUN --mount=type=cache,id=easyops-runtime-npm,target=/root/.npm npm ci --omit=dev --no-audit --no-fund \
    && npm cache clean --force

COPY --from=backend-build --chown=node:node /app/dist/server ./server
COPY --from=frontend-build --chown=node:node /app/dist ./public

USER node
EXPOSE 3000
ENTRYPOINT ["dumb-init", "--"]
CMD ["node", "server/index.js"]