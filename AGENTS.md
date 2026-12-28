# Matato agent guide

## Active application

The application is TypeScript: one Hono/WebSocket backend and React UI serve both Electron and the private web app.

## Agent prompts

Edit [src/prompt.ts](src/prompt.ts) to change Matato's built-in agent instructions. `taskGuidance` controls how bots take initiative and follow up. `systemPrompt` adds the session's workspace, timezone, memory settings, identity, and bot instructions when the Pi worker starts.

The same file formats host context, bot messages, webhook events, automation results, and document references. Keep persisted turn formats compatible with retry checks and transcript display. Pi's own prompt, tool descriptions, installed skills, and user-authored instructions remain separate inputs.

## Testing

All tests must use Cucumber or snapshot testing. Use Cucumber for unit, integration, and UI behavior tests. Write scenarios in `.feature` files and step definitions in sibling `.steps.ts` files.

Describe setup, action and expected result in domain language. Keep data on the scenario World. Use `@backend` for a fresh CLI instance, `@behavior @channel` for simulated Telegram, and `@dom` for UI behavior. Put JSX in a helper loaded after DOM setup. Use Scenario Outlines for repeated inputs.

Run `npm run unit` for Cucumber or filter with `npm run unit -- --tags @channel`. Run `npm run test:ui` for rendered snapshots in `tests/ui/**/*.test.tsx`. Reserve Vitest for these snapshots. For an intentional rendering change, run `npm run test:ui -- -u` and review each changed baseline. Run `npm test` for both suites.

See the [testing guide](.agents/testing.md) for fixtures, file layout, and commands.

## Internal references

Use the [Matato VM skill](.agents/skills/matato-vm/SKILL.md) when the user explicitly asks to connect to the Omarchy VM or run a PR's desktop app there.

## Pull requests and releases

Keep verification evidence local. Never commit or push run transcripts, evaluation reports, logs, screenshots, or recordings as evidence. Do not upload them or link to them in PR descriptions or comments.

Every PR title must use Conventional Commits with a required component scope:
`type(component): description`. Use `feat`, `fix`, `perf`, `docs`, `style`,
`refactor`, `test`, `build`, `ci`, `chore`, or `revert`. Examples:
`fix(cli): preserve the service key`, `feat(backend): add setup`, and
`chore(api): update tooling`.

## Checks

From the repository root:

```sh
npm ci
npm run check
npm test
matis check -f .
```

For shared Pi tools, run `npm ci --ignore-scripts`, `npm run check`, and `npm test` from `pi-package/`.

## Database queries

- Run application queries and transactions through Drizzle in `src/storage/`.
  Use typed builders for ordinary reads and writes.
- For complex SQLite queries, use Drizzle's `sql` template with `db.all`, `db.get`,
  or `db.run`, or compose a named `sql` fragment in a builder. Bind values with
  `${value}` in templates or `sql.placeholder()` in prepared builders. Do not
  concatenate SQL or use `sql.raw()`. Allowlist dynamic columns and sort orders.
- Preserve transaction behavior. Prepare repeated queries when measurements show
  a benefit. Keep native driver access for connection setup and instrumentation.

## UI

Use concise, self-explanatory field labels. Do not add instructional subtitles or helper text explaining what a field does or what to enter. Keep validation errors, relevant status messages, and warnings about destructive actions.

On mobile (viewport width below 900px), buttons must always show only an icon, including Save, Cancel, and destructive confirmations. Keep an accessible name with `aria-label` and a touch target of at least 44 × 44px. Use the shared `Action` and `ActionLink` components so this rule applies consistently. Desktop buttons may show text labels.

## Code readability

Use blank lines between imports, declarations, functions, and distinct logical steps. Optimize for readability, not minimum line count. Never remove useful spacing to meet line limits.

## Boundaries and safety

- Strict TypeScript: precise types, no explicit `any` or `unknown`, and `Array<Type>` rather than `Type[]`. Use camelCase for new filenames/functions/variables and guard clauses rather than deep nesting.
- Use Drizzle SQL migrations in `src/storage/migrations` for schema changes. Generate incremental migrations with `db:generate`; startup and `db:migrate` apply pending migrations through the Drizzle migrator. Databases from before the initial migration require a fresh install; never automatically wipe or baseline them.
