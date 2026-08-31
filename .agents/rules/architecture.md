# Architecture — Realtime Game Baseplate

## Overview

A server-authoritative, WebSocket-only realtime multiplayer platform. Games are pluggable
`GameAdapter`s registered in a `GameRegistry`. The platform core forwards every gameplay action
over a single generic channel and never knows a specific game.

## Data flow

```text
Client (Next.js + Zustand mirror)
  │  emit game_action (type, payload)   ───> GamesGateway
  │                                              │
  │                                              ▼
  │                                   GamesService.handleGameAction
  │                                              │ resolve adapter(room.gameType)
  │                                              ▼
  │                                    GameAdapter.handleAction(ctx, action)
  │                                              │ mutate RoomState (in memory)
  │                                              ▼
  │    <── room_state_updated  <────  broadcastRoomState(room)
  │    <── private_state_updated / role_assigned (per-socket, secret-only)
```

## Components

- **`games.core.game-adapter`** — the contract every game implements.
- **`games.core.game-registry`** — `Map<GameType, GameAdapter>`.
- **`games.core.games-bootstrap`** — registers all adapters on app bootstrap.
- **`games.games-service`** — room lifecycle (create/join/leave/reconnect/host-transfer),
  config sanitisation, viewer guards, and delegation to the registry.
- **`games.games-gateway`** — Socket.io endpoints. Only `GET /health` is REST.
- **`support/private-state.service`** — per-socket secret data (roles, secret words).
- **`support/player-session.service`** — opaque reconnect tokens.
- **`support/room-timer.service`** — server-owned named timers.

## Cross-cutting rules

- **Single gameplay channel**: `GAME_ACTION` with an `action.type` discriminator. Never add
  per-game socket events.
- **Server timers**: a game exposes `resolveTimer(room)`; the gateway arms it and calls
  `handleServerTimer`. Avoid raw timers.
- **Reconnection**: `joinRoom` remaps socket IDs through every adapter's `remapSocketIds`, and
  liveness is kept via `connected`.
- **Viewer mode**: mid-game joiners are marked `isViewer`; guards reject their actions.

## Concurrency model

Room state lives in `Map<string, RoomState>` in `GamesService`. A single NestJS node owns all rooms;
no cross-instance locking is attempted. Scale by sharding rooms per process.

## Schema of a game

```ts
interface GameAdapter {
  gameType: GameType;
  defaultConfig(room): void | Promise<void>;
  initState(room): void;
  startGame(ctx): StartResult | null;
  handleAction(ctx, action): RoomState | null;
  handleServerTimer?(ctx, name): RoomState | null;
  resetGame(ctx): RoomState | null;
  remapSocketIds(room, old, next): void;
  handleDisconnect?(ctx): RoomState | null;
  validateAction?(action): boolean;
}
```
