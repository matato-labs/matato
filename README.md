# Matato

<p align="center">
  <img src="docs/makerspace.png" alt="Two Matato mascots working at computers in a neon-lit makerspace" />
</p>

A local Pi agent workspace for Electron and the web. Both entry points share the same TypeScript backend, UI, SQLite data, agent conversations, automations, bot messaging, and Discord/Telegram integrations.

**Run Matato only in a trusted environment.** Pi trusts project files and Codex runs without a sandbox or approval prompts. Both can run commands and modify files outside the workspace with the permissions of your OS account.

## Install and run

Install the Pi CLI and configure its provider credentials first. Download the package for your OS and architecture from [GitHub Releases](https://github.com/matato-labs/matato/releases). The package includes the app runtime; Node.js is only required when building from source.

On Debian/Ubuntu, install the downloaded `.deb` with `sudo apt install ./<package>.deb`, then run:

```sh
matato           # Open the desktop app
matato backend   # Start only the backend at http://127.0.0.1:4000
matato --help    # Show CLI usage
```

For a ZIP, extract and keep the full app folder. On Linux, use `./resources/launcher.sh` in that folder instead of `matato`. On macOS, use `"./Matato.app/Contents/Resources/launcher.sh"`. Open the desktop app from your OS app launcher, or use the launcher without arguments. Stop a foreground backend with `Ctrl+C`.

## MCP configuration for Matato bots

To add an MCP server only for Matato bots, register it in Matato's workspace:

```sh
cd ~/.config/matato/workspace
# Replace the example URL with your server's actual MCP endpoint.
pi mcp add --local t3-code --url http://127.0.0.1:1234/mcp
pi mcp list
```

Run as Matato's OS user, then restart the bot sessions. For development, use `~/.config/matato-dev/workspace`; for a custom data directory, use `<data-directory>/workspace`.

`--local` writes `.pi/mcp.json` in that workspace. Bots still load global configuration from `~/.pi/agent/`. If you already added this server globally, remove it with `pi mcp remove t3-code` first.

## Development

See the [desktop runbook](docs/desktopRunbook.md) for private backend setup and recovery.

Use Node.js 24 or newer, npm and an installed, configured Pi CLI. [CI](.github/workflows/ci.yml)
uses Node.js 24. Release tooling requires Node.js 26.13 or newer.
[mise.toml](mise.toml) pins the local version. Install Matis for the
repository analysis check. Start at the repository root.

### Run with development data

```sh
npm ci
npm ci --ignore-scripts --prefix pi-package
npm run build
npm run dev
```

The build produces the UI and backend under `dist/`. The development command starts
the TypeScript server. Open <http://127.0.0.1:4000> and [test a conversation](docs/getting-started.md).
For a production web app, use `npm run backend` after the build. Keep the API private. Stop the server before running `npm run desktop`, which builds and launches Electron.

Leave `NODE_ENV` unset for development. **Do not use `npm run backend` for disposable tests.**
That command starts the built CLI, which defaults to production data.
Check [paths](docs/desktopRunbook.md) before launching. Use a separate OS account for tests that
must not access real Pi settings. Never use live channels or credentials as test fixtures.

### Find the change point

- [Bootstrap](src/server/bootstrap.ts) wires the backend. Both [Electron](src/desktop/main.ts)
  and the [web server](src/server/main.ts) use it. Check [API registration](src/server/api/index.ts)
  and [React UI](src/ui/App.tsx) together for contract changes.
- [Prompt construction](src/prompt.ts) formats host context and turns.
  Preserve persisted formats for retries and transcripts. [Pi startup](src/pi/index.ts)
  loads workers. Shared tools live in [pi-package/extensions](pi-package/extensions/).
- Keep queries in [storage](src/storage/). Use Drizzle builders and bind values.
  For schema changes, edit [schema.ts](src/storage/schema.ts), run `npm run db:generate`
  and review the incremental SQL and metadata in [migrations](src/storage/migrations/).
  Test on a fresh development database and a compatible disposable copy.
  Startup and `npm run db:migrate` apply pending migrations. Check the
  [Drizzle target](drizzle.config.ts) before either operation.

### Verify the change

```sh
npm run check
npm test
matis check -f .
(cd pi-package && npm run check && npm test)
```

The root check covers types, lint, formatting and architecture. The last line checks the
shared Pi package separately. Use the [test guide](.agents/testing.md) for focused runs.
For example, `npm test -- --project ui` runs the UI project. Review failures before
updating snapshots.

Follow [AGENTS.md](AGENTS.md). Use a scoped title such as
`docs(workspace): explain bot instructions`. Keep verification evidence local.
Do not commit, upload or link logs, screenshots, recordings or test reports in a PR.

[Documentation](docs/index.md)
