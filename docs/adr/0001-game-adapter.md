# ADR-0001: Pluggable GameAdapter registry

- Status: accepted
- Date: 2026-08-31

## Context

A realtime game platform has two very different kinds of change:
1. **Platform work** — rooms, reconnection, broadcasts, timers, i18n.
2. **Game work** — a single game's rules and board.

The first version of this platform hosted twelve games behind one `GamesService`
with a long `switch` over `GameType`. Adding a game meant editing many
co-located files (a gateway handler, a service method, a config sanitizer, a
store action, a view switch) — every game bled into the platform.

## Decision

Introduce a single **`GameAdapter`** interface and a **`GameRegistry`** that
maps `GameType -> GameAdapter`. The platform (`GamesService` + `GamesGateway`)
addresses games *only* through that interface. A game's client interactions run
over one generic channel, `game_action`, dispatched by an `action.type`
discriminator.

The adapter owns:
- room-state initialisation (`initState`) and config defaults,
- starting a round,
- handling generic actions,
- server-driven timers (`resolveTimer` / `handleServerTimer`),
- reconnection socket remapping,
- disconnection reconciliation,
- an optional per-player privacy filter (`filterPrivateState`).

## Alternatives considered

- **Big switch + per-game events** — familiar, but couples platform to games
  and grows linearly with each game.
- **Plugin npm packages / dynamic import** — powerful, but heavy for a
  template and harder to reason about in a monorepo.
- **Message-bus / shared protocol with a schema registry** — overkill here;
  WebSocket state already flows through one process.

## Consequences

- Adding a game touches **three** places: an adapter file, a registry entry,
  and a UI view. The platform stays generic.
- The generic `game_action` channel keeps the gateway small and uniform.
- Timers are gateway-driven, so games never manage `setTimeout` directly.
- Downside: a game that needs bespoke socket events must express them via the
  generic action contract rather than adding new events.
