# AGENTS.md — Realtime Game Baseplate

## Quick commands

```bash
pnpm install            # pnpm@9.1.0, Node >=20.19.0
cp .env.example .env    # optional overrides
pnpm dev                # turbo dev (web:3000 + api:3001)
pnpm build              # build packages then apps
pnpm -F api test        # Jest unit tests
pnpm lint               # eslint across all packages
pnpm test:e2e           # Playwright (web)
pnpm format             # Prettier
```

Build order matters: `pnpm dev` depends on `^build`. When you change `@repo/types`, run
`pnpm build` before the apps will see the changes.

## Architecture constraints

- **WebSocket-only backend**: all communication is via Socket.io events through `GamesGateway`.
  The only REST endpoint is `GET /health` (Swagger at `/api` in dev). Do not add new `@Controller`
  classes.
- **In-memory game state**: rooms live in `Map<string, RoomState>` inside `GamesService`. There is
  no database. Do not persist game state.
- **Server-authoritative**: the client never mutates state. Client emits `game_action` →
  server processes via the matching `GameAdapter` → broadcasts `room_state_updated`. The Zustand
  store (`useGameStore`) is a read-only mirror.
- **Private data**: roles/secret words are stored in `PrivateStateService` and emitted to the owning
  socket via `role_assigned` / `private_state_updated` — never in broadcast `RoomState`.
- **Single generic gameplay channel**: use `GAME_ACTION` with an `action.type` discriminator.
  Do not add per-game socket events.
- **Timers**: always use `RoomTimerService`, never raw `setInterval`/`setTimeout`.
- **Reconnection**: `GamesService.joinRoom` remaps socket IDs via the adapter's `remapSocketIds`.
  `UserState.connected` / `hasBeenHost` support reconnection and host rotation.

## Adding a game — 3 touch points

The platform is decoupled via `GameAdapter`. Add a game by touching only these:

1. **`packages/types/src/<game>.ts`** — define the game's state interface; expose it on `RoomState`
   (in `core.ts`) as an optional field. Rebuild `@repo/types`.
2. **`apps/api/src/games/<game>/<game>.adapter.ts`** — implement `GameAdapter`
   (`defaultConfig`, `initState`, `startGame`, `handleAction`, `resetGame`, `remapSocketIds`,
   `handleDisconnect`, and optionally `resolveTimer`/`handleServerTimer`/`validateAction`).
   Include a `<game>.adapter.spec.ts`. Then register it:
   - add to the `adapters` array in `apps/api/src/games/core/games-bootstrap.ts`
   - add it to the providers in `apps/api/src/games/games.module.ts`
3. **`apps/web/src/components/games/<game>/<Game>View.tsx`** — create the view, add it to the switch
   in `apps/web/src/components/games/GameView.tsx`, add its i18n keys to
   `apps/web/src/i18n/dictionaries/{schema,en,th}.ts`, and add the `GameType` to
   `SUPPORTED_GAME_TYPES` in `apps/web/src/i18n/dictionaries/index.ts`.

See the `create-new-game` skill (`.agents/skills/create-new-game/SKILL.md`) for the full walkthrough.

## Game module pattern

Each game lives in three places:

```text
apps/api/src/games/<game>/         -> GameAdapter + *.spec.ts
apps/web/src/components/games/<g>/ -> view component + i18n keys
packages/types/src/<game>.ts       -> state interfaces + config
```

`GamesBootstrap` registers all adapters into `GameRegistry`. `GamesGateway` routes only the
generic `game_action` event. `GamesService` delegates resolution/lifecycle to the registry.

## Monorepo boundaries

| Package          | Contains                              | Import rules              |
| ---------------- | ------------------------------------- | ------------------------- |
| `@repo/types`    | shared types, enums, `SOCKET_EVENTS`  | imported by api + web     |
| `apps/web`       | Next.js frontend                      | must NOT import from api  |
| `apps/api`       | NestJS backend                        | must NOT import from web  |

## AI Agent workflows & temp scripts

- Temporary scripts must go in `tmp-script/` (git-ignored).
- Keep this file and `.agents/` current when the architecture changes.

## Git conventions

- Conventional Commits (`feat:`, `fix:`, `refactor:`, `docs:`, `chore:`)
- Branches: `feature/<name>`, `fix/<name>`, `docs/<name>`
