# GuildManager Data Model

All Firestore collections for this app are prefixed with `guildmanager-` to isolate artifacts in the shared Firebase project.

## Collections

- `guildmanager-users`
  - `id`, `email`, `displayName`, `authProvider`
  - optional Discord link fields: `discordUserId`, `discordLinkedAtUtc`, `discordLinkSource`
- `guildmanager-guilds`
  - `name`, `description`, `discordUrl`, `logoUrl`
  - `ownerUserId`, `inviteCode`, `timezone`, `prepOffsetMinutes`
- `guildmanager-guild-members`
  - `guildId`, `userId`, `role` (`master|officer|member`), `status`
- `guildmanager-guild-applications`
  - `guildId`, `userId`, `source` (`search|invite`), `status`
- `guildmanager-player-builds`
  - `guildId`, `userId`, `classTag`, `roleTag`, `gearScore`, `garmothUrl`
- `guildmanager-war-schedule-definitions`
  - `guildId`, `name`, `scheduleType`, `eventType`
  - `timezone`, `prepTimeLocal`, `startTimeLocal`, `durationMinutes`
- `guildmanager-war-events`
  - `guildId`, `scheduleDefinitionId`, `eventType`, `title`, `timezone`
  - `prepAtUtc`, `startAtUtc`, `endAtUtc`, `status`
  - optional cancellation fields
- `guildmanager-war-attendance`
  - `guildId`, `eventId`, `userId`, `status`, `actualAttended`

## Time Strategy

- Persist canonical timestamps as UTC strings.
- Store source schedule timezone for event generation and auditability.
- Convert to user local timezone in the client UI.
