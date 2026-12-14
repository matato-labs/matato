# Matato Pi documentation

Matato Pi runs local Pi bots, conversations and scheduled tasks in Electron or a private web app.

## Choose a task

- [Install the app and get a first reply](getting-started.md).
- [Set bot instructions, share work and configure tools](bots.md).
- [Talk to a bot and control playback](liveVoice.md).
- [Read, edit and protect PDFs](pdf-tools.md).
- [Schedule work or accept webhook events](automations.md).
- [Connect Telegram or Discord and check delivery](channels.md).
- [Run a private backend and locate its data](desktopRunbook.md).
- [Move from a previous installation](renameMigration.md).
- [Build, test and change the application](development.md).
- [Diagnose startup, connection and task failures](troubleshooting.md).

## Key terms

A **bot** (called an **agent** in parts of the code) has instructions and a model configuration.
Its **standing conversation** collects messages and results over time.
A **session** holds a Pi interaction history. Each scheduled run starts a separate session.
The **workspace** is a directory that bots share, not a private folder for each bot.
A **channel** connects a bot to an external messaging service.
A **webhook** accepts events from a sender. It does not give the sender a management interface.
