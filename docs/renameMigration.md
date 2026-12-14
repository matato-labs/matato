# Move from a previous installation

Use this checklist when an older deployment uses a different app name, command or data path.
For a normal update with a compatible database, keep the same OS user and paths.
Startup applies pending Drizzle migrations. It does not discover other installations.

1. Record the old executable, OS account, data and session paths, and service configuration.
   Pause scheduled jobs and disconnect channels before the move. Stop automatic restarts.
2. Stop all instances and workers. Make an [offline backup](desktopRunbook.md).
   Keep the old executable and its matching backup together. Verify that you can recover
   provider credentials, channel tokens and other secrets without reading them into chat.
3. Update service commands and shortcuts to use `matato-pi` or `matato-pi backend`.
   Review the service environment. Remove obsolete credentials and bridge variables.
   Do not copy worker tokens into a launcher.
4. Check the [target paths](../src/server/paths.ts). The database name is `matato-pi.sqlite3`.
   A different path can produce an empty workspace. Renaming a file cannot convert its schema.
   For a database that predates the initial migration, use a fresh install.
   Never wipe the original, edit migration records or force a baseline.
5. Start only the new instance. [Native secret storage](../src/storage/nativeSecrets.ts)
   uses the canonical data directory. A database copy alone cannot restore credentials.
   Reconfigure missing values through Settings from their secure source.
6. Verify the expected workspace and run a [private test](getting-started.md).
   Check the timezone and delivery targets before reconnecting channels or enabling schedules.

If verification fails, stop the new instance. Restore the matching offline backup and old
executable together. Never point an older binary at an upgraded database.
Reconcile any external actions before resuming jobs.

[Documentation](index.md)
