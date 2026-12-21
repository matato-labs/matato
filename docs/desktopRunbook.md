# Run a private backend

Use the [installed launcher](getting-started.md) as the same OS user who configured Pi.
The desktop starts its own backend. Choose desktop or backend, not both for the same data.

## Choose a port and origin

```sh
PORT=4100 matato backend
```

Wait for `Matato listening on` and open <http://127.0.0.1:4100>.
The [HTTP listener](../src/server/httpLifecycle.ts) binds to loopback.
Changing the port does not isolate storage.

For a private HTTPS proxy on the same host, set the exact public-facing **private** origin:

```sh
MATATO_EXTERNAL_ORIGIN=https://office.example.ts.net matato backend
```

Replace the example host. Include the HTTPS port if nonstandard. Do not include credentials,
a subpath, query or fragment. Forward HTTP and WebSocket upgrades to the local listener.
Keep the browser origin intact. For [live voice](liveVoice.md), allow direct WebRTC
connections from the client to OpenAI. The host needs HTTPS and secure WebSocket access to OpenAI.

Alternatively, use `matato backend --tailscale` with a connected local Tailscale client.
The [Tailscale helper](../src/cli/tailscale.ts) allows the local node's HTTPS hostname on
`PORT` (default 4000). Configure Tailscale Serve separately to proxy that HTTPS port to
the loopback backend. Restrict access to trusted operators. Do not publish the app.
[Origin checks](../src/server/security.ts) do not authenticate users.

In Electron, save a remote **Name** and **Server URL** under **Settings → Connections**.
Switch machines in **Conversations**. Saving the address alone does not switch machines.

## Locate state

[Path selection](../src/server/paths.ts) tests for the exact value `NODE_ENV=PROD`.
The [installed launcher](../src/cli/launcher.sh) and [backend CLI](../src/cli/main.ts)
default to this mode. With no override, the source development server uses development paths.

| Mode | Data directory | Pi sessions |
| --- | --- | --- |
| PROD | `~/.config/matato` | `~/.pi/agent/sessions` |
| Development | `~/.config/matato-dev` | `sessions/` inside the data directory |

Existing installations continue to use their previous data directory and database if no database exists at the new path. You do not need to move the data.

The data directory contains `matato.sqlite3`, `workspace/`, `memory/`,
`custom-pi-package/` and `logs/`. Startup creates the directories and
[applies pending migrations](../src/storage/database.ts). Native credentials live outside SQLite.

## Stop and back up

Quit Electron or send Ctrl+C to the foreground backend. Wait for workers to exit.
If shutdown fails, follow [shutdown recovery](troubleshooting.md) before copying files.
Back up the complete data directory, including SQLite sidecar files, and the session directory.
Production sessions can include unrelated Pi work. Protect the backup accordingly.
Keep a secure way to recover credentials separately.

[Documentation](index.md)
