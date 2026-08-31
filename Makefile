# Realtime Game Baseplate — local dev shortcuts
# `make dev`   -> run turbo (web:3000 + api:3001) on the host
# `make docker`-> build + run via Docker Compose (production target)
# `make docker-dev` -> build + run via Docker Compose with hot reload

.PHONY: install dev build test lint format docker docker-dev docker-down clean

install:
	pnpm install

## Run the whole stack with Turborepo on the host.
dev:
	pnpm dev

build:
	pnpm build

test:
	pnpm -F api test

lint:
	pnpm lint

format:
	pnpm format

## Build + run the production image (single container, ports 3000/3001).
docker:
	docker compose up --build

## Build + run a hot-reload dev container (mounts source).
docker-dev:
	docker compose -f docker-compose.dev.yml up --build

docker-down:
	docker compose down

clean:
	rm -rf apps/*/dist apps/*/.next packages/*/dist
