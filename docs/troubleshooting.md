# Troubleshoot Matato Pi

Identify the machine, OS user and [data directory](desktopRunbook.md) first.
Use **Settings → Diagnostics** when available. For startup failures, inspect the active
data directory's `logs/` locally. Keep transcripts, credentials and logs private.

## The app will not start

- **No display:** use `matato-pi backend` on a headless host. Open the private web app
  after the listening message.
- **Port occupied:** look for a running desktop or backend first. Stop it normally.
  If a different application owns port 4000, try `PORT=4100 matato-pi backend`.
  Never change ports to bypass an active workspace owner.
- **Shutdown unconfirmed:** do not restart or reuse the directory while a worker might
  still run. Send Ctrl+C again to retry [backend cleanup](../src/server/main.ts).
  Confirm exit before restarting.
- **Database rejected or workspace empty:** check the exact `NODE_ENV` value and account.
  Stop the app before making changes. Check the [data paths and backup instructions](desktopRunbook.md).
  Do not remove locks, delete data or edit migration history.

## The web app opens but disconnects

Test the loopback URL on the server first. If it works, check the [private proxy](desktopRunbook.md).
Match the HTTPS hostname and port to the configured origin. Forward WebSocket upgrades.
The Tailscale flag does not configure Serve. Do not disable origin checks or expose the API.
After reconnecting, inspect the conversation before resending a prompt.

## A bot cannot answer or save credentials

Run `pi` as the app user. Confirm that the executable is on that user's path and that
the selected provider and model work. Check **Model** in the bot settings.
A voice API key is separate from Pi provider credentials.

For native storage errors, unlock the host's credential store. On Linux, provide a session
D-Bus and persistent Secret Service in the backend user's session. See the
[native storage adapter](../src/storage/nativeSecrets.ts). Check whether the app moved
to a different directory before replacing values. Never ask a bot to print a secret.

## A task appears missing

Check the [schedule](automations.md), saved timezone and enabled state. A run cannot see
earlier messages. Include required inputs in its prompt. For webhook submissions, check
the event ID and standing conversation. For [channels](channels.md), check provider status,
sender allow list and the delivery receipt. A timeout does not prove that an action failed.
Check external effects before retrying.

For microphone or playback failures, use [voice recovery](liveVoice.md).
For empty PDF text or rejected output paths, check the [PDF tool limits](pdf-tools.md).

[Documentation](index.md)
