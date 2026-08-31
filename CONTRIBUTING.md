# Contributing

Thanks for helping make this baseplate better.

## Getting set up

```bash
pnpm install
cp .env.example .env
pnpm dev
```

## Development workflow

1. Branch off `main`: `feature/<name>`, `fix/<name>`, `docs/<name>`.
2. Make changes, then verify:

   ```bash
   pnpm build
   pnpm lint
   pnpm -F api test
   ```

3. Commit with [Conventional Commits](https://www.conventionalcommits.org/):
   `feat:`, `fix:`, `refactor:`, `docs:`, `chore:`.

## Adding a game

Follow `AGENTS.md` and the `create-new-game` skill. The golden rule: touch only the 3 registration
points, keep the platform generic, and add a unit test for your adapter.

## Code style

- Prettier (`pnpm format`) and ESLint must pass.
- No `any` in new code where avoidable.
- No comments unless they explain a non-obvious decision.
- Keep the platform decoupled — games communicate only through `GameAdapter`.

## Design rules

- **Server-authoritative** state; never trust the client.
- **Private data** (roles, secrets) goes through `PrivateStateService`, not `RoomState`.
- **Timers** go through `RoomTimerService`.
- **No REST controllers** for gameplay.

## License

By contributing you agree your contributions are licensed under [MIT](./LICENSE).
