# UI Specification (MVP Implementation Snapshot)

## Global Rules

- Mobile-first responsive layout.
- All key pages are route-based and directly navigable.
- Time values display in user local timezone.

## Implemented Route Surface

- `/login`
- `/guilds/discover`
- `/guilds/create`
- `/guilds/:guildId/calendar`
- `/guilds/:guildId/events/:eventId`
- `/guilds/:guildId/roster`
- `/guilds/:guildId/approvals`
- `/guilds/:guildId/schedules`
- `/settings/profile`

## Core Screens

- Login:
  - Discord sign-in
  - Email/password sign-in
- Guild Directory:
  - Search guilds
  - Apply/join actions
- Calendar:
  - Event list with RSVP actions
  - Event detail route link
- Roster:
  - Member build save and list
- Approvals:
  - Pending member approve/reject
- Schedules:
  - Recurring/one-off schedule creation
  - Generated events support
- Settings:
  - Discord user ID linkage
  - Leave guild
  - Sign out
