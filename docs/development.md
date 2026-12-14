# Build and test Matato Pi

Use Node.js 24 or newer, npm and an installed, configured Pi CLI. [CI](../.github/workflows/ci.yml)
uses Node.js 24. [mise.toml](../mise.toml) pins the local version. Install Matis for the
repository analysis check. Start at the repository root.

## Run with development data

```sh
npm ci
npm ci --ignore-scripts --prefix pi-package
npm run build
npm run dev
```

The build produces the UI and backend under `dist/`. The development command starts
the TypeScript server. Open <http://127.0.0.1:4000> and [test a conversation](getting-started.md).
Stop it before running `npm run desktop`, which builds and launches Electron.

Leave `NODE_ENV` unset for development. **Do not use `npm run backend` for disposable tests.**
That command starts the built CLI, which defaults to production data.
Check [paths](desktopRunbook.md) before launching. Use a separate OS account for tests that
must not access real Pi settings. Never use live channels or credentials as test fixtures.

## Find the change point

- [Bootstrap](../src/server/bootstrap.ts) wires the backend. Both [Electron](../src/desktop/main.ts)
  and the [web server](../src/server/main.ts) use it. Check [API registration](../src/server/api/index.ts)
  and [React UI](../src/ui/App.tsx) together for contract changes.
- [Prompt construction](../src/prompt.ts) formats host context and turns.
  Preserve persisted formats for retries and transcripts. [Pi startup](../src/pi/index.ts)
  loads workers. Shared tools live in [pi-package/extensions](../pi-package/extensions/).
- Keep queries in [storage](../src/storage/). Use Drizzle builders and bind values.
  For schema changes, edit [schema.ts](../src/storage/schema.ts), run `npm run db:generate`
  and review the incremental SQL and metadata in [migrations](../src/storage/migrations/).
  Test on a fresh development database and a compatible disposable copy.
  Startup and `npm run db:migrate` apply pending migrations. Check the
  [Drizzle target](../drizzle.config.ts) before either operation.

## Verify the change

```sh
npm run check
npm test
matis check -f .
(cd pi-package && npm run check && npm test)
```

The root check covers types, lint, formatting and architecture. The last line checks the
shared Pi package separately. Use the [test guide](../.agents/testing.md) for focused runs.
For example, `npm test -- --project ui` runs the UI project. Review failures before
updating snapshots.

Follow [AGENTS.md](../AGENTS.md). Use a scoped title such as
`docs(workspace): explain bot instructions`. Keep verification evidence local.
Do not commit, upload or link logs, screenshots, recordings or test reports in a PR.

[Documentation](index.md)
