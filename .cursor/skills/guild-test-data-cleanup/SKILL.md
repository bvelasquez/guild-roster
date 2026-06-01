---
name: guild-test-data-cleanup
description: Safely resets Firestore test data for one guild document in guildmanager-guilds by deleting only records scoped to that guildId. Use when the user asks to clean/reset guild test data, return to a clean slate, or purge one guild's test fixtures without touching other production data.
---

# Guild Test Data Cleanup

## Purpose

Use this skill to remove test data for exactly one guild document ID from `guildmanager-guilds` and all dependent guild-scoped collections, while protecting every other guild and user record.

## Required Safety Rules

- Never run broad deletes across full collections.
- Never delete by user ID for this task.
- Only target one guild at a time using `--guildId` and `--confirmGuildId`.
- Require both values to match exactly.
- Always run dry-run first.
- Only execute deletion after explicit user confirmation in the same chat.
- Project must remain `jacobroblox-3f9f0`.

## Cleanup Command

Run from repo root:

```bash
npm run cleanup:guild-test-data -w apps/api -- --guildId "<guildDocId>" --confirmGuildId "<guildDocId>" --dryRun
```

Execute only after user confirms:

```bash
npm run cleanup:guild-test-data -w apps/api -- --guildId "<guildDocId>" --confirmGuildId "<guildDocId>" --execute
```

## Workflow

1. Ask user for the exact guild document ID from `guildmanager-guilds`.
2. Repeat the provided ID back to the user before running commands.
3. Run dry-run command and report per-collection counts.
4. Ask for explicit confirmation phrase:
   - `CONFIRM DELETE <guildDocId>`
5. If confirmation is provided exactly, run execute command.
6. Report final deletion summary and state that only guild-scoped rows plus that guild doc were removed.

## Data Scope Deleted By Script

- `guildmanager-war-attendance` where `guildId == <guildDocId>`
- `guildmanager-war-events` where `guildId == <guildDocId>`
- `guildmanager-war-schedule-definitions` where `guildId == <guildDocId>`
- `guildmanager-player-builds` where `guildId == <guildDocId>`
- `guildmanager-guild-applications` where `guildId == <guildDocId>`
- `guildmanager-guild-members` where `guildId == <guildDocId>`
- `guildmanager-guilds/<guildDocId>` document

## Response Template

Use this output shape after dry-run and execute:

```markdown
Target guild: <guildDocId>
Mode: <dry-run or execute>
Project: jacobroblox-3f9f0

Per-collection summary:
- guildmanager-war-attendance: <count>
- guildmanager-war-events: <count>
- guildmanager-war-schedule-definitions: <count>
- guildmanager-player-builds: <count>
- guildmanager-guild-applications: <count>
- guildmanager-guild-members: <count>
- guildmanager-guilds: <count>
```
