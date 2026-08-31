---
name: create-new-game
description: >-
  Use this skill when the user asks to "create a new game", "add a game", or "build a new mini-game"
  for the Realtime Game Baseplate platform. It guides you through the pluggable GameAdapter pattern —
  server-authoritative state, private roles, timers, and a single generic GAME_ACTION channel.
---

# Create New Game - Realtime Game Baseplate

Unlike a switch-case monolith, this platform is decoupled through a **`GameAdapter`** interface.
Adding a game touches only **3 places**, and the platform never needs to know your game.

## Game Module File Structure

```text
realtime-game-baseplate/
├── packages/types/src/
│   ├── core.ts                  <-- (Modify) add GameType + optional state field on RoomState
│   └── my-game.ts               <-- (New) game state interface + config
│
├── apps/api/src/games/
│   ├── core/
│   │   └── games-bootstrap.ts   <-- (Modify) add your adapter to the `adapters` array
│   ├── games.module.ts          <-- (Modify) add your adapter to providers
│   └── my-game/
│       ├── my-game.adapter.ts   <-- (New) implements GameAdapter
│       └── my-game.adapter.spec.ts  <-- (New) unit tests
│
└── apps/web/src/
    ├── components/games/
    │   ├── GameView.tsx              <-- (Modify) render your view by GameType
    │   └── my-game/MyGameView.tsx    <-- (New) game UI
    ├── i18n/dictionaries/            <-- (Modify) add keys in schema.ts, en.ts, th.ts
    └── i18n/dictionaries/index.ts    <-- (Modify) add GameType to SUPPORTED_GAME_TYPES
```

## Step 1: Types (`@repo/types`)

1. Create `packages/types/src/<game>.ts` with your `MyGameState` interface and config.
2. In `packages/types/src/core.ts`: add your `GameType`, and add `myGameState?: MyGameState` to
   `RoomState`.
3. **IMPORTANT**: rebuild with `pnpm build` (packages build first).

## Step 2: Backend (`apps/api`)

1. Create `apps/api/src/games/<game>/<game>.adapter.ts` implementing `GameAdapter`:
   - `defaultConfig(room)` — seed sensible room config defaults.
   - `initState(room)` — set `room.<game>State = { ... }`. Called on create AND reset.
   - `startGame(ctx)` — validate (host, min players), flip `room.status` to `PLAYING`, set state.
   - `handleAction(ctx, action)` — the **generic gameplay heart**. Switch on `action.type`.
     Return the updated room, or `null` to reject.
   - `resetGame(ctx)`, `remapSocketIds(room, old, new)`, `handleDisconnect(ctx)`.
   - Optional: `resolveTimer(room)` + `handleServerTimer(ctx, name)` for server-driven countdowns,
     and `validateAction(action)` to harden payloads.
2. **Use the injectable services**: `PrivateStateService` for anything secret; `RoomTimerService`
   for timers. Never `setInterval`/`setTimeout` directly.
3. Register it: add to the `adapters` array in `core/games-bootstrap.ts`, and to the providers in
   `games.module.ts`.

## Step 3: Frontend (`apps/web`)

1. `useGameStore` already mirrors `RoomState` + private state and exposes a generic
   `gameAction(type, payload)` — no new store wiring needed for basic actions.
2. Create `<Game>View.tsx` under `components/games/<game>/`. Read `room.<game>State` and
   `useGameStore((s) => s.gameAction)`. Use Tailwind + Framer Motion + `lucide-react`.
3. Add the `GameType` case in `components/games/GameView.tsx`.
4. Add i18n keys to `i18n/dictionaries/{schema,en,th}.ts`.
5. Add the `GameType` to `SUPPORTED_GAME_TYPES` in `i18n/dictionaries/index.ts`.

## Constraints & Rules

- **Server-authoritative**: the client NEVER mutates state. Emit `game_action`; react to
  `room_state_updated` / private emits.
- **No new socket events**: use the single `GAME_ACTION` channel with an `action.type` discriminator.
- **No REST controllers** for game logic.
- **No database** by design — state lives in memory.
