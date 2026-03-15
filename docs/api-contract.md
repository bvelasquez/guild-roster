# GuildManager REST API Contract

Base URL:

- Local API dev: `http://localhost:5056`
- Deployed: `https://us-central1-jacobroblox-3f9f0.cloudfunctions.net/guildmanagerApi`

All protected endpoints require `Authorization: Bearer <firebase-id-token>`.

## Session and User

- `GET /auth/session`
- `POST /users/me/discord-link`
- `POST /users/me/discord-id`

## Guild Discovery and Membership

- `POST /guilds`
- `GET /guilds/search?q=<query>`
- `GET /guilds/:guildId`
- `POST /guilds/:guildId/invites`
- `POST /guilds/:guildId/join`
- `POST /guilds/:guildId/apply`
- `POST /guilds/:guildId/applications/:applicationId/withdraw`
- `GET /guilds/:guildId/applications`
- `POST /guilds/:guildId/members/:memberId/approval`
- `POST /guilds/:guildId/members/:memberId/kick`
- `POST /guilds/:guildId/leave`

## Build Profiles

- `GET /guilds/:guildId/builds`
- `PUT /guilds/:guildId/builds/me`

## Scheduling and Attendance

- `POST /guilds/:guildId/schedules`
- `GET /guilds/:guildId/schedules`
- `GET /guilds/:guildId/events`
- `POST /guilds/:guildId/events/:eventId/attendance`
- `POST /guilds/:guildId/events/:eventId/cancel`

## Role Guardrails

- `master|officer`: approve/reject applications
- `master`: kick members
- `master|officer`: cancel events
- `member+`: RSVP and build profile updates
