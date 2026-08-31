# syntax=docker/dockerfile:1

# ---------- base tooling ----------
FROM node:20-alpine AS base
ENV PNPM_HOME=/pnpm
ENV PATH=$PNPM_HOME:$PATH
RUN corepack enable && corepack prepare pnpm@9.1.0 --activate

# ---------- install deps ----------
# Copy the workspace manifests first so pnpm can install without the source.
FROM base AS deps
WORKDIR /app
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml turbo.json ./
COPY packages/config/package.json ./packages/config/package.json
COPY packages/types/package.json ./packages/types/package.json
COPY apps/api/package.json ./apps/api/package.json
COPY apps/web/package.json ./apps/web/package.json
RUN pnpm install --frozen-lockfile

# ---------- build ----------
FROM deps AS build
ARG NEXT_PUBLIC_API_URL=http://localhost:3001
ENV NEXT_PUBLIC_API_URL=$NEXT_PUBLIC_API_URL
COPY . .
RUN pnpm build

# ---------- dev (hot reload) ----------
# Mount source over /app/apps and /app/packages in docker-compose.dev.yml.
FROM build AS dev
EXPOSE 3000 3001
CMD ["pnpm", "dev"]

# ---------- prod ----------
# Single container runs both the NestJS API and the Next.js app.
FROM build AS prod
ENV NODE_ENV=production
EXPOSE 3000 3001
CMD ["sh", "-c", "node apps/api/dist/main.js & exec pnpm --filter web start"]
