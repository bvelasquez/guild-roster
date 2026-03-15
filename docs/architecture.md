# GuildManager Architecture

## Stack

- Frontend: Vite + React + TypeScript (`apps/web`)
- API: Firebase Functions + Express + TypeScript (`apps/api`)
- Data: Firestore in `jacobroblox-3f9f0`
- Shared contracts: `shared/types`

## Data Flow

1. User authenticates via Firebase Auth.
2. Web app acquires ID token and calls REST API.
3. API validates token, enforces guild role authorization, and persists to Firestore.
4. Web app renders UTC timestamps in user local timezone.

## Multi-tenant and Isolation

- Every document includes `guildId` where applicable.
- Collection names are prefixed (`guildmanager-*`) because Firebase project is shared.

## Key Domain Rules

- Leader-only kick.
- Members can leave and reapply.
- Guild discovery/apply works without invite code.
- Invite code is convenience path.
- Cancelling an event deletes all RSVP attendance rows for that event.
