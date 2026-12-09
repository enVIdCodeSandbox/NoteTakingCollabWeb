FROM node:26-alpine AS base
WORKDIR /app

# Install dependencies
FROM base AS deps
COPY package.json package-lock.json* ./
RUN npm ci || npm install

# Build Next.js production bundle
FROM base AS builder
COPY --from=deps /app/node_modules ./node_modules
COPY . .
ENV NEXT_TELEMETRY_DISABLED=1
RUN npm run build

# Production runtime
FROM base AS runner
WORKDIR /app
ENV NODE_ENV=production
ENV NEXT_TELEMETRY_DISABLED=1
ENV PORT=3000
ENV HOSTNAME=0.0.0.0
# Default persistent storage locations inside the container (override via Docker volumes & env vars)
ENV DATA_DIR=/data/db
ENV MEDIA_STORAGE_DIR=/data/media
ENV ADMIN_EMAIL=""
ENV DISABLE_SIGNUPS="false"

RUN mkdir -p /data/db /data/media

COPY --from=deps /app/node_modules ./node_modules
COPY --from=builder /app/.next ./.next
COPY --from=builder /app/package.json ./package.json
COPY --from=builder /app/next.config.ts ./next.config.ts
COPY --from=builder /app/server ./server
COPY --from=builder /app/src ./src

EXPOSE 3000
VOLUME ["/data/db", "/data/media"]

CMD ["node", "server/index.ts"]
