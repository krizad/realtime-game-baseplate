---
name: create-new-game
description: >-
  Use this skill when the user asks to "create a new game", "add a game", "build a new mini-game",
  or extend the Realtime Game Baseplate with a new game. It walks through the full pluggable
  GameAdapter pattern — server-authoritative state, private roles, gateway-driven timers, and the
  single generic GAME_ACTION channel — for the current monorepo structure.
---

# Create New Game — Realtime Game Baseplate

The platform is decoupled through a **`GameAdapter`** interface registered in a `GameRegistry`.
The core (`GamesService` + `GamesGateway`) never knows your game; it only calls the adapter. This
skill lists the exact files to touch.

> **Rule of thumb**: copy the shape of an existing game. `who-first` is the simplest reference.
> Borrow from `who-am-i` for AI + privacy filtering, `who-know` for roles + secret word, and
> `saboteur` for server timers + a board.

## Files you'll touch (3 areas, ~9 files)

```text
packages/types/src/
  my-game.ts                 (new)  game state interface + config
  core.ts                    (mod)  add GameType + `myGameState?` on RoomState + RoomConfig fields
  index.ts                   (mod)  export * from './my-game'

apps/api/src/games/
  my-game/my-game.adapter.ts       (new)  implements GameAdapter
  my-game/my-game.adapter.spec.ts  (new)  unit tests
  core/games-bootstrap.ts          (mod)  add adapter to the `adapters` array
  games.module.ts                  (mod)  add adapter to providers
  games.service.ts                 (mod)  add new config keys to `sanitizeRoomConfig`

apps/web/src/
  components/games/my-game/MyGameView.tsx  (new)  the game UI
  components/games/GameView.tsx            (mod)  case for the GameType
  i18n/dictionaries/schema.ts              (mod)  game i18n keys
  i18n/dictionaries/{en,th}.ts             (mod)  translations
  i18n/dictionaries/index.ts               (mod)  add GameType to SUPPORTED_GAME_TYPES
```

## The GameAdapter contract

```ts
import { GameType, RoomState } from '@repo/types';
import { GameAdapter, GameContext, GameAction, StartResult }
  from '../core/game-adapter';

@Injectable()
export class MyGameAdapter implements GameAdapter {
  readonly gameType = GameType.MY_GAME;              // NOT a string literal
  constructor(private readonly privateState: PrivateStateService) {}

  defaultConfig(room: RoomState) {}                  // seed room.config defaults
  initState(room: RoomState) {}                      // create + reset: set room.myGameState
  startGame(ctx: GameContext): Promise<StartResult | null> | StartResult | null {
    // validate host + min players -> room.status = PLAYING -> return { room, roles? }
    return null;
  }
  handleAction(ctx: GameContext, action: GameAction): RoomState | null {
    // dispatch on action.type; return the mutated room or null to reject
    return null;
  }
  handleDisconnect(): RoomState | null { return null; }   // drop unused params
  remapSocketIds(room: RoomState, oldSocketId: string, newSocketId: string): void {}
  resetGame(ctx: GameContext): RoomState | null { return null; }

  // Optional hooks:
  // filterPrivateState?(room, socketId, data)   withholds private fields from a socket
  // resolveTimer?(room): { name, deadline } | null   next server-driven deadline
  // handleServerTimer?(ctx, timerName): RoomState | null
  // validateAction?(action): boolean             harden incoming payloads
}
```

`GameContext` gives you `room`, `requesterId`, `playerId`, `isHost`, `isViewer`.
`StartResult.roles` is `Record<socketId, { role }>` — the gateway emits `role_assigned` to each.

## Step 1 — Shared types (`@repo/types`)

1. Create `packages/types/src/my-game.ts`:
   ```ts
   export interface MyGameState { phase: 'LOBBY' | 'PLAYING'; ... }
   export type MyGameConfigKey = ...;
   ```
2. `core.ts`: add to `GameType` enum, add `myGameState?: MyGameState` to `RoomState`, and add any
   config fields to `RoomConfig`.
3. `index.ts`: `export * from './my-game';`
4. Rebuild: `pnpm build` (packages build first; turbo `^build` handles the order).

## Step 2 — Backend adapter (`apps/api`)

1. `apps/api/src/games/my-game/my-game.adapter.ts`:
   - `defaultConfig` sets defaults only if not already set (`??=`).
   - `initState` is called on create **and** reset — always start from a clean state.
   - `startGame` validates the host (`ctx.isHost`) and min players, flips `room.status`,
     sets `room.myGameState`, and returns `{ room, roles? }`.
   - `handleAction(ctx, action)` is the heart: switch on `action.type`, read `action.payload`,
     mutate `ctx.room`, return it (or `null` to reject).
   - **Use injectables**: `PrivateStateService` for secrets (roles, secret words, hands),
     `RoomTimerService` for timers. Never `setInterval`/`setTimeout`.
   - Server-driven timers: implement `resolveTimer(room)` returning `{ name, deadline }`, and
     `handleServerTimer(ctx, name)`. The gateway arms/cancels them — you never touch `setTimeout`.
   - `remapSocketIds` must re-point **every** socket reference you store (`currentTurn`, votes,
     role/hand keys via `privateState.remapSocketId`...).
   - Privacy: store secrets per socket, then implement `filterPrivateState` to drop a field for the
     owner (see `who-am-i`).
2. Write `my-game.adapter.spec.ts` (Jest) — see any `*.adapter.spec.ts` for the fixture shape.
3. Register:
   - `core/games-bootstrap.ts`: add `myGameAdapter` to the `adapters` array (and constructor).
   - `games.module.ts`: add `MyGameAdapter` to `providers`.
4. If you added `RoomConfig` fields, mirror the accepted values in `GamesService.sanitizeRoomConfig`
   (in `games.service.ts`) so client `update_config` can set them.

## Step 3 — Frontend (`apps/web`)

1. Create `components/games/my-game/MyGameView.tsx`:
   - Read `room.myGameState` from `useGameStore((s) => s.room)`.
   - Read private state via `useGameStore((s) => s.privateState)` (per-socket secrets).
   - Emit actions with `useGameStore((s) => s.gameAction)`:
     `gameAction('MY_ACTION', { foo: 1 })` → server receives `{ type: 'MY_ACTION', payload: { foo: 1 } }`.
   - You do **not** rewire the socket — `useGameStore` already connects, mirrors `RoomState`,
     and broadcasts `room_state_updated`. Add i18n using `useTranslate()`.
   - Tailwind for styling; `framer-motion` + `lucide-react` available.
2. `GameView.tsx`: add a `case GameType.MY_GAME:` returning `<MyGameView />`.
3. i18n: add keys to `i18n/dictionaries/schema.ts` (the `Dictionary` interface) and the matching
   `en.ts` / `th.ts`. Use dot-path keys via `t('gameMyGame.someKey')`.
4. `i18n/dictionaries/index.ts`: add `GameType.MY_GAME` to `SUPPORTED_GAME_TYPES` so the game shows
   on the home screen.

## Gotchas (from porting the bundled games)

- **Don't rely on `_`-prefixed params** to silence unused-arg lint — this ESLint config flags them
  (`no-unused-vars`). Drop the parameter if it's trailing, or order params so used ones come last.
- **`gameType` must be `GameType.X`** (an enum member), not `'X' as const`.
- The single gameplay channel is **`GAME_ACTION`**. Do **not** add new per-game socket events — add
  a new `action.type` string instead, and list it in your adapter's valid-actions array.
- `PRIVATE_STATE_UPDATED` is broadcast per socket via `PlayerStateService` → your `filterPrivateState`
  hook decides what each player sees.
- Rebuild `@repo/types` after changing any type (or rerun `pnpm build`).
- Keep `pnpm build / lint / pnpm -F api test` green; add a spec mirroring the existing game specs.

## Verify

```bash
pnpm build
pnpm lint
pnpm -F api test
# optional live check (two sockets):
#  tmp-script/<game>-smoke.js  (git-ignored scratch)
```
