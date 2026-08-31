# Realtime Game Baseplate

<p align="center">
  <strong>A server-authoritative baseplate for building realtime multiplayer games.</strong><br/>
  Next.js + NestJS + Socket.io in a Turborepo, with a decoupled <code>GameAdapter</code> registry.
</p>

<p align="center">
  <img alt="TypeScript" src="https://img.shields.io/badge/TypeScript-3178C6?logo=typescript&logoColor=white&style=for-the-badge" />
  <img alt="Next.js" src="https://img.shields.io/badge/Next.js-black?logo=next.js&logoColor=white&style=for-the-badge" />
  <img alt="NestJS" src="https://img.shields.io/badge/NestJS-E0234E?logo=nestjs&logoColor=white&style=for-the-badge" />
  <img alt="Socket.io" src="https://img.shields.io/badge/Socket.io-black?logo=socket.io&logoColor=white&style=for-the-badge" />
  <img alt="Turborepo" src="https://img.shields.io/badge/Turborepo-000000?logo=turborepo&logoColor=white&style=for-the-badge" />
</p>

---

## Why this exists

Most realtime game tutorials stop at a single toy (e.g. one tic-tac-toe board). This
baseplate is the **other half**: the full platform around a game — room lifecycle, lobby,
reconnection, server-authoritative state, private roles, broadcast, timers, i18n —
all wired so that **adding a game is a single, clean step**.

The core idea is a **`GameAdapter`** interface. The platform (`GamesService` + `GamesGateway`)
talks only to that interface and never knows a specific game. That one seam is what makes
games pluggable and the whole thing reusable.

## Included games

These ship with the baseplate as working examples of the `GameAdapter` pattern:

| Game          | Description                                                | Shows                                                                       |
| ------------- | ---------------------------------------------------------- | --------------------------------------------------------------------------- |
| **Who First** | Reaction race — press first, but not before "GO".          | Generic `GAME_ACTION`, server-driven countdown timer, reconnection          |
| **Who Am I**  | Guess the secret word on your card using yes/no questions. | AI word generation (Gemini), in-memory word bank, per-player privacy filter |
| **Who Know**  | Social deduction around a secret word.                     | Roles, private secret word, questioning timer, voting resolution            |
| **Saboteur**  | Tunnel-building card game — dig for gold, trust no one.    | Full turn engine, board placement helpers, action cards, gold pick          |

All are fully playable and covered by unit + end-to-end socket tests.

## What's in the box

- **Real-time multiplayer** over Socket.io, server-authoritative.
- **Room system**: create/join/leave, host rotation, viewer mode.
- **PrivacY**: private per-player state + private roles never broadcast.
- **Reconnection**: opaque reconnect tokens with a grace window.
- **Timers**: a single server-owned `RoomTimerService`; no ad-hoc `setInterval`.
- **i18n**: Thai (default) + English with a dot-path `t()` hook.
- **Registry-based games**: add a game by implementing one `GameAdapter`.
- **Agent-friendly DX**: `AGENTS.md` + a `create-new-game` skill for AI coding assistants.

## Tech stack

- **Frontend**: Next.js (App Router), React, Tailwind CSS, Zustand
- **Backend**: NestJS, Socket.io
- **Monorepo**: Turborepo, pnpm
- **Testing**: Jest (unit), Playwright (e2e)
- **AI** (optional): Google Gemini (used by the Who Am I game example)

## Getting started

> **No `.env` and no database required.** The Who Am I "AI generated" mode is
> the one optional extra — set `GEMINI_API_KEY` only if you want it; everything
> else runs without configuration.

### Prerequisites

- Node.js ≥ 20.19.0 (see `.nvmrc`)
- pnpm 9.1.0 (or use `make`/Docker if you prefer)

### Run with pnpm (Turborepo) — zero config

```bash
pnpm install
pnpm dev
```

- Web: http://localhost:3000
- API: http://localhost:3001
- Swagger docs (dev): http://localhost:3001/api

No `.env` or database required — app defaults are baked in, and ports can be
overridden with `PORT` (api) and `WEB_PORT` (web). There is also a
`Makefile`:

```bash
make dev      # pnpm dev
make docker   # docker compose up --build  (production image)
make docker-dev  # docker compose -f docker-compose.dev.yml up --build  (hot reload)
```

### Run with Docker

```bash
# production-style single container (web:3000 + api:3001)
docker compose up --build

# dev with source mounted (hot reload)
docker compose -f docker-compose.dev.yml up --build
```

For Docker, `Dockerfile` has two targets: `dev` and `prod`.

### Tests

```bash
pnpm build
pnpm -F api test         # unit tests
pnpm lint
pnpm test:e2e            # Playwright (web)
```

## Architecture

```text
┌─────────────┐   game_action / room events   ┌──────────────────────┐
│  apps/web   │  ───────────────────────────▶ │  apps/api            │
│  Next.js    │                               │  NestJS + Socket.io  │
│  Zustand ▷──│  ◀───────────────┬─────────── │  GamesGateway ───────▶ GamesService
│  (read-only │   room_state/     │            │                        │
│  mirror)    │   private_state   │            │                        ▼
└─────────────┘                    │            │                 ┌──────────────┐
                                   │            │                 │ GameRegistry │ ──▶ GameAdapter(s)
                                   │            │                 └──────────────┘
                                   │            └──▶ RoomTimerService / PrivateState / PlayerSession
```

A client **never mutates state**. It emits an action; the server processes it through the
matching `GameAdapter` and broadcasts `room_state_updated`. The Zustand store is a read-only
mirror. Secret/role data is delivered only to the owning socket.

### The GameAdapter seam

```ts
interface GameAdapter {
  gameType: GameType;
  defaultConfig(room): void | Promise<void>;
  initState(room): void; // create + reset
  startGame(ctx): StartResult | null; // may be async (AI)
  handleAction(ctx, action): RoomState | null; // the generic GAME_ACTION
  handleServerTimer(ctx, timerName): RoomState | null;
  resetGame(ctx): RoomState | null;
  remapSocketIds(room, oldSocket, newSocket): void; // reconnection
  handleDisconnect(ctx): RoomState | null;
  filterPrivateState?(room, socketId, data); // privacy gate
  validateAction?(action): boolean; // optional hardening
}
```

`GameContext` carries `room`, `requesterId`, `playerId`, `isHost`, `isViewer` so a game can
make server-authoritative decisions without touching the socket layer.

The rationale for this design is recorded in [ADR-0001](docs/adr/0001-game-adapter.md).

## Adding a new game (3 steps)

1. **Backend** — create `apps/api/src/games/<game>/<game>.adapter.ts` implementing `GameAdapter`,
   then register it in `apps/api/src/games/core/games-bootstrap.ts` (the `adapters` array) and add
   it to `GamesModule` providers.
2. **Types** — add the game's state to `packages/types/src` and expose it on `RoomState`.
3. **Frontend** — create the view under `apps/web/src/components/games/<game>/`, add it to
   `GameView`'s switch, and add its i18n keys.

See the full walkthrough in `AGENTS.md` / the `create-new-game` skill for AI assistants.

## Project structure

```text
realtime-game-baseplate/
├── apps/
│   ├── web/    # Next.js frontend
│   └── api/    # NestJS + Socket.io server
├── packages/
│   ├── types/  # Shared types + game states
│   └── config/ # Shared tsconfig
├── .agents/    # AI agent docs + skills
└── .github/    # CI
```

## Deployment

The Docker story (`docker compose up --build`) is the simplest way to run the
whole stack. To host it publicly:

### API server → Render

A `render.yaml` Blueprint ships with the repo. Connect the repo to Render and
it scaffolds the API service automatically (build via pnpm, run `node
dist/main`, health check at `/health`).

1. In Render: **New → Blueprint**, select this repo.
2. Set `CORS_ORIGIN` to your deployed web origin (e.g. `https://your-web.vercel.app`).
3. Optionally set `GEMINI_API_KEY` for the Who Am I AI word mode.

### Web app → Vercel

`.github/workflows/deploy-vercel.yml` deploys `apps/web` via the
`amondnet/vercel-action` on push (production on `main`, preview on PRs).

1. Create a Vercel project connected to this repo (root: `apps/web`).
2. Add GitHub secrets: `VERCEL_TOKEN`, `VERCEL_ORG_ID`, `VERCEL_PROJECT_ID`.
3. Set `NEXT_PUBLIC_API_URL` to your deployed API origin (Vercel bakes it in
   at build time).

> No database to provision — all game state is in-memory.

## Contributing

See [CONTRIBUTING.md](./CONTRIBUTING.md). We keep a clean, tested, and agent-legible repo.

## License

[MIT](./LICENSE)
