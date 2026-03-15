---
name: BDO Guild Roster MVP
overview: Build a greenfield Vite + Firebase Functions REST application for multi-tenant guild roster and war attendance, delivering only MVP features first while structuring data/services for rapid Phase 2 analytics and charts.
todos:
  - id: bootstrap-repo
    content: Initialize project skeleton for Vite web app, Firebase Functions API, shared types, docs, and baseline tooling.
    status: completed
  - id: define-domain
    content: Write data model and API contract docs, then implement Firestore collections/indexes and typed DTOs.
    status: completed
  - id: ui-spec
    content: Produce initial UI spec and wireframe-level layouts for MVP screens, navigation, and role-specific actions.
    status: completed
  - id: authz-core
    content: Implement Discord auth integration and API authz middleware for guild-scoped role permissions.
    status: completed
  - id: guild-membership
    content: Build guild creation, guild discovery/search + apply flow, invite link join convenience, pending requests, guild master approval workflow, and leave/kick membership actions.
    status: completed
  - id: build-profiles
    content: Implement member build/profile management with class, gear score, and garmoth link.
    status: completed
  - id: schedule-engine
    content: Implement schedule definitions and rolling war event generation for recurring and one-off schedules with UTC storage and timezone-safe generation/display.
    status: completed
  - id: attendance-flow
    content: Implement RSVP and optional actual attendance marking with leader-only controls.
    status: completed
  - id: qa-deploy
    content: Add lint/typecheck/test/build scripts, real-project local testing setup, and deployment docs/scripts for Firebase Hosting/Functions.
    status: completed
  - id: phase2-prep
    content: Add Phase 2-ready query patterns and placeholders for class/role analytics charts without shipping analytics UI in MVP.
    status: completed
  - id: milestone-gates
    content: Execute build/test/browser validation at each milestone and pause for user checkpoint approval before continuing.
    status: completed
isProject: false
---

# BDO Guild Roster MVP Plan

## Scope and Delivery Strategy

- **Phase 1 (MVP)**: Discord auth + Email/Password auth, multi-tenant guild creation + membership approval, guild discovery/search + apply flow, share-invite convenience flow, player roster profile (class/gear/garmoth link), war schedule definition + auto-generated events, attendance marking, leader attendance confirmation, member leave flow, guild leader kick flow, and single-event cancellation by leadership.
- **Phase 2 (quick follow-up)**: guild composition analytics (class balance, role imbalance), pie/bar visualizations by guild and per war event.
- Build as **web frontend (Vite)** + **Firebase Functions REST API** + **Firestore** + **Firebase Hosting**.

## Proposed Architecture (Greenfield)

- Frontend app for authenticated UX and role-aware screens.
- REST API in Firebase Functions for all data writes/reads (no direct Firestore writes from client).
- Firebase Auth with Discord OAuth and Email/Password providers.
- Firestore for tenant, roster, schedules, events, attendance, and approval state.
- Time model: store canonical timestamps in UTC, preserve guild schedule timezone metadata, and render event times in each logged-in user's local timezone.

```mermaid
flowchart LR
  user[GuildMember] --> web[ViteWebApp]
  web --> auth[FirebaseAuth_Discord]
  web --> api[FirebaseFunctions_REST]
  api --> db[Firestore]
  gm[GuildMaster] --> web
  api --> scheduler[ScheduleGenerator]
  scheduler --> db
```



## Repository and App Skeleton

- Initialize monorepo-ish layout:
  - `[/apps/web](/apps/web)`: Vite + React + TypeScript UI.
  - `[/apps/api](/apps/api)`: Firebase Functions TypeScript REST API.
  - `[/shared/types](/shared/types)`: shared DTOs and enums.
  - `[/docs](/docs)`: architecture, API contract, data model, operational notes.
- Add strict lint/format/test setup from day one:
  - ESLint + TypeScript checks for both apps.
  - Unit tests (Vitest) for schedule generation and permission logic.
  - API integration tests against real Firebase project resources in a controlled MVP environment.

## Domain Model (Firestore)

- `[/docs/data-model.md](/docs/data-model.md)` to define collections and indexes:
  - `users`: auth identity + profile metadata, including optional Discord linkage fields (`discordUserId`, `discordLinkedAtUtc`, `discordLinkSource: oauth|manual`).
  - `guilds`: tenant entity (`name`, `description`, `discordUrl`, `logoUrl`, `ownerUserId`, `inviteCode`, settings).
  - `guildMembers`: user↔guild mapping (`role`: `master|officer|member`, `status`: `pending|approved|rejected`).
  - `guildApplications`: user applications to guilds from search or invite-link entry (`pending|approved|rejected|withdrawn`).
  - `playerBuilds`: class, gear score, optional role tags, garmoth URL.
  - `warScheduleDefinitions`: reusable schedule templates.
  - `warEvents`: materialized attendance events generated from definitions.
  - `warAttendance`: member RSVP (`attending|tentative|not_attending`) + optional leader-marked actual attendance.
  - `warEvents` lifecycle fields: `status` (`scheduled|cancelled`), `cancelledAtUtc`, `cancelledByUserId`, `cancellationReason` (optional).
  - Cancellation policy: when an event is cancelled, all associated `warAttendance` rows are deleted (no stale RSVP records retained).
- Design for Phase 2 by including optional normalized fields now:
  - `classTag`, `roleTag`, and denormalized `guildId` on attendance/build docs for efficient aggregate queries.

## Auth and Authorization

- Firebase Auth supports two sign-in methods for MVP:
  - Discord OAuth (primary/recommended for guild users).
  - Email/Password (standard fallback option).
- Backend enforces guild-scoped authorization on every endpoint:
  - Only guild master/officers approve members.
  - Only guild leader can kick members.
  - Members only edit their own build and RSVP.
  - Leaders can mark actual attendance.
  - Only guild master/officers can cancel a scheduled event.
  - Members can leave guild voluntarily; kicked/left users become guildless and may apply to another guild.
- Add middleware in API app for:
  - identity extraction,
  - guild membership/role checks,
  - consistent error contract.

### Discord OAuth Setup (Firebase + Discord)

- Configure a Discord application in Discord Developer Portal:
  - Create app name for guild roster product.
  - Add OAuth2 redirect URIs for Firebase auth handler (local dev + production hosting domain).
  - Capture `DISCORD_CLIENT_ID` and `DISCORD_CLIENT_SECRET`.
- Configure Firebase Authentication for project `jacobroblox-3f9f0`:
  - Enable `Discord` as OAuth provider in Firebase Auth.
  - Set Discord client ID/secret in provider config.
  - Register authorized domains for local + production frontend hosts.
- Frontend auth integration requirements:
  - Use Firebase Auth `signInWithPopup` with Discord provider for web MVP.
  - Persist user profile basics from Firebase token (discord UID, display name, avatar URL) on first sign-in.
- Backend/API requirements:
  - Validate Firebase ID token on all protected endpoints.
  - Resolve guild role from `guildMembers` collection for authorization decisions.
  - Support linking Discord to existing non-Discord accounts for future bot integration use cases.
- Environment and docs requirements:
  - Document all required auth env vars and callback URLs in `[/docs/env.md](/docs/env.md)`.
  - Add OAuth setup runbook with screenshots/checklist in `[/docs/deploy.md](/docs/deploy.md)` to reduce setup drift.

### Email/Password Auth Setup (Firebase)

- Configure Firebase Authentication for project `jacobroblox-3f9f0`:
  - Enable `Email/Password` provider in Firebase Auth.
  - Decide MVP password policy baseline (minimum length and reset flow).
- Frontend auth UX requirements:
  - Login screen offers both options: `Continue with Discord` and `Sign in with Email`.
  - Support create account, sign in, sign out, forgot/reset password flows.
  - Keep guild onboarding flow identical regardless of auth provider.
  - In profile settings, provide `Connect Discord` and `Set Discord User ID` options for users who started with Email/Password.
- Backend/API requirements:
  - Treat both providers uniformly via validated Firebase ID token.
  - Store provider metadata on user profile (`authProvider: discord|password`) for support/debug only, not authorization.
  - Persist optional Discord linkage metadata for non-Discord accounts to support future Discord bot workflows.
- Security requirements:
  - Email verification is not required for MVP; authenticated users can proceed with guild flows based on role permissions.
  - Add rate-limit/abuse considerations for email/password endpoints in ops notes.

## MVP Feature Plan

- **Guild onboarding**
  - Create guild with metadata and generated invite link/code.
  - Join via share link/code (convenience) => pending membership request.
  - Search guild directory and apply without invite code.
  - Guild master approval UI + endpoint.
  - Member leave guild action; guild leader kick member action.
- **Roster + build profile**
  - Member sets class + gear score + garmoth link.
  - Guild leader roster view with filters.
- **War scheduling system**
  - Support schedule definition types:
    - recurring: e.g. `T1 Node War` Mon-Fri with prep `17:30 America/Los_Angeles`, start `18:00 America/Los_Angeles`.
    - one-off or recurring: e.g. `Siege War` Sunday, specific date or recurrence rule.
  - Generate future `warEvents` from definitions (rolling window, e.g. next 6-8 weeks).
  - Handle DST safely by storing schedule timezone and computing event timestamps in UTC.
  - Display all event times in the member's local timezone in UI, with optional per-user timezone override (default from browser IANA zone).
- **Attendance workflow**
  - Members RSVP per event.
  - Leader can optionally mark actual attendance outcome.
  - If event is cancelled, all RSVPs for that event are deleted and UI shows cancellation banner/reason.

## Initial UI Design Specification (MVP)

- Design principles:
  - Fast decisions during war prep windows (minimal clicks to RSVP or cancel event).
  - Role-aware UI: members see RSVP/profile tasks; leaders/officers see approvals, scheduling, cancellation controls.
  - Mobile-first responsive behavior with desktop-enhanced data density.
  - Mandatory UI rule: all current and future UI designs in this project must be mobile friendly.
  - All features must be reachable through explicit app routes and clickable links.

### Global App Shell

- Top bar: guild switcher, current timezone badge (`Your time: America/Chicago`), profile menu.
- Left nav (desktop) / bottom tabs (mobile): `Calendar`, `Roster`, `Approvals`, `Schedules`, `Settings`.
- Persistent status area for system notices (cancelled event, pending approvals, schedule generation warnings).

### Core Screens and Key Interactions

- `Login`:
  - Primary CTAs: `Continue with Discord` and `Sign in with Email`.
  - On first login, route to guild join/create chooser.
  - If user has no guild membership, route to `Guild Directory` as the default home.
- `Guild Join/Create`:
  - Join by invite link/code (convenience path).
  - Search guilds and apply directly without invite code.
  - Create guild form: name, description, discord URL, logo URL.
- `Guild Directory`:
  - Search by guild name and open guild profile.
  - Apply to guild directly from guild detail.
  - Show application status (`pending|approved|rejected`) and allow withdraw/reapply.
- `Calendar`:
  - Month + agenda toggle.
  - Event cards show prep time, start time, and status in user-local timezone.
  - RSVP segmented control: `Attending`, `Tentative`, `Not Attending`.
  - Cancelled events use muted styling + reason banner.
- `Event Detail`:
  - Header: event type (`T1 Node War`, `Siege War`), source schedule, timezone note (`Stored UTC, shown in your local time`).
  - Leader/officer actions: `Cancel Event` modal with optional reason.
  - Attendance panel with counts + member list.
- `Roster`:
  - Table/cards with class, gear score, garmoth link, attendance reliability indicators (Phase 2-ready placeholder).
  - Filters: class, role tag, attendance status for selected event.
- `Approvals` (leader/officer):
  - Pending join requests queue with quick actions `Approve`/`Reject`.
- `Member Management` (leader only):
  - Kick member action with confirmation modal.
  - Kicked members are removed from the guild and can apply to another guild.
- `Profile/Settings`:
  - Member self-service action: `Leave Guild`.
  - Leaving guild removes active membership and redirects user to guild directory/search.
  - Discord integration controls: `Connect Discord` (OAuth link) and manual `Discord User ID` entry for later bot integration.
- `Schedules` (leader/officer):
  - Definition builder for recurring and one-off events.
  - Example templates:
    - `T1 Node War`: Mon-Fri, prep 5:30 PM, start 6:00 PM, guild timezone anchor.
    - `Siege War`: Sunday recurring or specific date one-off.
  - Preview panel: next 8 generated events (shown in leader's local timezone + UTC tooltip).

### Timezone UX Rules

- Store all event/prep/end timestamps in UTC.
- Show local times everywhere by default using browser timezone; allow optional user override in profile settings.
- Add hover/secondary text with UTC to reduce cross-timezone confusion in coordination.
- For DST boundary weeks, show explicit label: `Time adjusted for daylight saving`.

### MVP UI States to Design Up Front

- Empty states: no guild, no schedules, no upcoming events.
- Loading states: skeleton cards for calendar and roster.
- Error states: API failure banners with retry actions.
- Permission states: hide/disable leader actions for members, with clear explanatory text.

### UI Deliverables (Phase 1)

- Low-fidelity wireframes for all core screens (desktop + mobile key views).
- Clickable flow prototype for:
  - Discord login -> join/create guild -> pending/approved member.
  - leader schedule creation -> auto-generated events -> member RSVP -> leader event cancellation.
- Basic design tokens (color, spacing, typography, status colors) ready for component implementation.
- Include full route map and deep-link behavior in wireframes/prototype; every linked action must resolve to a valid in-app route.

### Initial UI Design (v0)

- **App shell**
  - Left nav (desktop): `Calendar`, `Roster`, `Schedules`, `Approvals` (role-gated), `Settings`.
  - Top bar: active guild switcher (future multi-guild support), timezone pill (`Local: America/Chicago`), profile menu.
  - Mobile: bottom tab bar (`Calendar`, `Roster`, `More`) with role pages under `More`.
- **Visual system (MVP baseline)**
  - Neutral dark-friendly palette with status accents:
    - `attending` = green, `tentative` = amber, `not_attending` = red, `cancelled` = gray.
  - Card-first layout for calendar/events; dense table toggle for roster on desktop.
  - Typography: clear hierarchy for event time + date first, event type second, metadata third.
- **Calendar page layout**
  - Header row: date range picker, view switch (`Month`, `Week`, `Agenda`), timezone helper text.
  - Event card anatomy:
    - Title + event type badge (`T1 Node War`, `Siege War`).
    - Prep/start/end shown in local timezone.
    - RSVP control inline.
    - If cancelled, remove RSVP controls and show cancellation reason.
- **Event detail layout**
  - Left column: timeline (`Prep`, `Start`, `End`) and schedule source details.
  - Right column: attendance summary (`Attending/Tentative/Not` counts) and member list with filters.
  - Leader/officer action panel: `Cancel event` primary danger action with confirmation modal.
- **Roster page layout**
  - Default desktop view: sortable table (`Member`, `Class`, `Gear Score`, `Role Tag`, `Garmoth`).
  - Mobile view: stacked cards with class icon, gear score, and quick profile link.
  - Empty state CTA for members who have not completed class/gear profile.
- **Schedules page layout**
  - Schedule definition form with:
    - type (`Recurring` or `One-off`),
    - days/date selectors,
    - prep/start time,
    - timezone anchor,
    - recurrence controls.
  - Real-time preview list of generated events (next 8) shown in local time with UTC tooltip.

```mermaid
flowchart TD
  login[Login_DiscordOrEmail] --> chooser[JoinOrCreateGuild]
  chooser --> discover[GuildDirectorySearch]
  chooser --> pending[PendingApproval]
  chooser --> memberHome[CalendarHome]
  discover --> pending
  discover --> memberHome
  pending --> memberHome
  memberHome --> rsvp[RSVPEvent]
  memberHome --> roster[RosterView]
  memberHome --> schedules[LeaderSchedules]
  schedules --> generated[GeneratedWarEvents]
  generated --> cancel[CancelSingleEvent]
```

### Guild Master Onboarding (New Guild Creation)

- **Goal of onboarding**
  - Get a new guild master from first login to a shareable, active guild with at least one war schedule definition and generated events.
- **Entry point**
  - User signs in via Discord or Email/Password and is identified as first-time user (no guild memberships yet).
  - App routes to `Join or Create Guild` with `Create Guild` emphasized.
- **Step 1: Create guild profile**
  - Required fields: `Guild Name`.
  - Optional fields: description, Discord invite URL, logo URL.
  - User submits form -> backend creates `guild` and `guildMember` record with role `master` and status `approved`.
- **Step 2: Configure default scheduling**
  - Wizard asks for:
    - guild timezone anchor (default `America/Los_Angeles`),
    - default prep offset (default `-30m`),
    - whether to create starter templates.
  - Recommended starter templates:
    - `T1 Node War` recurring Mon-Fri (`prep 17:30`, `start 18:00` in guild timezone),
    - `Siege War` recurring Sunday at `18:00` or one-off specific date.
- **Step 3: Generate initial events**
  - System materializes upcoming events from definitions (e.g. next 8 weeks) and stores UTC timestamps.
  - Confirmation screen shows local preview times for guild master + UTC tooltip.
- **Step 4: Invite members**
  - Guild master receives shareable invite link/code (convenience path only).
  - Copy/share actions available immediately from success screen and from settings later.
- **Step 5: First-run checklist**
  - Checklist cards on dashboard:
    - `Complete your build profile` (class, gear score, garmoth link),
    - `Review pending member requests`,
    - `Verify upcoming war events`,
    - `Post invite link in Discord`.
- **Step 6: Operational handoff**
  - Guild master lands on `Calendar` with onboarding tips dismissed after completion.
  - Role-gated quick actions remain visible: `Create schedule`, `Approve members`, `Cancel event`.

### Guild Master Onboarding Acceptance Criteria (MVP)

- New user can create a guild in one guided flow with no manual backend setup.
- Guild master role is automatically assigned on creation.
- Onboarding flow works consistently for both Discord and Email/Password authenticated users.
- Guildless users can search and apply to guilds without a share code.
- Email/Password users can optionally link Discord later or manually provide a Discord user ID from settings.
- At least one schedule definition can be created in onboarding and events are auto-generated.
- Generated events are persisted in UTC and displayed in the user local timezone.
- Guild master can copy invite link and use it immediately for member signups.
- Onboarding can be skipped and resumed; completion state is tracked per guild master user.

## API Surface (Initial Contract)

- `[/docs/api-contract.md](/docs/api-contract.md)`: define REST resources/endpoints.
- Core resources:
  - `/auth/session` (session/user context)
  - `/users/me/discord-link` (link/unlink Discord account metadata)
  - `/users/me/discord-id` (set/update manual Discord user ID)
  - `/guilds` (create/read/update)
  - `/guilds/search` and `/guilds/:guildId` (guild discovery/detail)
  - `/guilds/:guildId/apply` and `/guilds/:guildId/applications/:applicationId/withdraw`
  - `/guilds/:guildId/invites` (create/regenerate)
  - `/guilds/:guildId/join` and `/guilds/:guildId/members/:memberId/approval`
  - `/guilds/:guildId/members/:memberId/kick` (guild leader only)
  - `/guilds/:guildId/leave` (member self-service)
  - `/guilds/:guildId/builds`
  - `/guilds/:guildId/schedules`
  - `/guilds/:guildId/events`
  - `/guilds/:guildId/events/:eventId/attendance`
  - `/guilds/:guildId/events/:eventId/cancel` (leader/officer only; single-event cancellation)
- Add OpenAPI spec later if desired; start with typed DTO contract in `/shared/types`.

## Routing and Navigation Rules (MVP)

- All in-app links must map to a valid route and be navigable via click/tap and direct URL access.
- Required baseline routes:
  - `/login`
  - `/guilds/discover`
  - `/guilds/create`
  - `/guilds/:guildId`
  - `/guilds/:guildId/calendar`
  - `/guilds/:guildId/events/:eventId`
  - `/guilds/:guildId/roster`
  - `/guilds/:guildId/approvals`
  - `/guilds/:guildId/schedules`
  - `/settings/profile`
- Route guards:
  - unauthenticated users -> `/login`
  - authenticated but guildless users -> `/guilds/discover`
  - role-restricted pages/actions (approvals, schedules, kick member, cancel event) require guild role checks.

## BDO Schedule Assumptions for MVP

- Use configurable defaults in guild settings:
  - default node war window `18:00-19:00` local guild timezone,
  - default prep offset `-30m` (prep starts `17:30` for `18:00` event).
- Seed default timezone as `America/Los_Angeles` and permit later change per guild.
- Store `scheduleSource: manual|template` and `eventType` (`node_war|siege_war|custom`) to support future rule expansion.
- Persist event timestamps as UTC (`startAtUtc`, `prepAtUtc`, `endAtUtc`) plus source timezone metadata for audit/debug.
- Client converts UTC timestamps to local display times (e.g. browser timezone or user-selected override) across calendar, event detail, and RSVP views.

## Phase 2 Readiness (Quick Follow-up)

- Add analytics endpoints and UI components without schema migration:
  - class distribution pie chart (guild-wide and per event RSVP subset),
  - role imbalance indicators and trend snapshots.
- Keep current MVP APIs compatible; only additive fields/endpoints.

## Testing, Quality, and Deployment

- Required CI tasks (for every change where applicable):
  - `lint`, `typecheck`, `test`, and production `build` for web + api.
- Add tests for event lifecycle transitions (`scheduled -> cancelled`), RSVP deletion on cancel, and authorization checks for leader/officer cancellation rights.
- Add membership lifecycle tests for apply/approve/reject, leave guild, and leader-only kick behavior (including reapply to another guild after removal).
- Local development must use real Firebase project resources (no emulator mode for MVP/initial testing).
- Local frontend dev server runs on port `3056` (`npm run dev` targets Vite on `http://localhost:3056`).
- Execute browser-based UI validation during implementation at each major step against local app + real Firebase backend/auth.
- Use provided MVP test credentials for complete flow validation (login, guild lifecycle, scheduling, attendance, cancellation, leave/kick, reapply).

### Milestone Checkpoints and Approval Gates (Mandatory)

- Work proceeds in milestone order with a hard stop after each checkpoint for your validation and explicit OK before moving on.
- At each checkpoint, required validation is:
  - `lint`, `typecheck`, `test`, and `build` pass for current implemented scope.
  - browser-based validation on `http://localhost:3056` for all impacted routes/flows.
  - role-based permission checks for leader, officer, and member where relevant.
  - concise report of implemented scope, validation results, and known gaps.
- No new major milestone starts until prior checkpoint is approved.

### Checkpoint Plan (MVP)

- **Checkpoint 1: Foundation + authentication**
  - Scope: project bootstrap, app shell/routes, Firebase wiring, Discord + Email/Password auth.
  - Validate: login/logout, protected routes, guildless redirect to discovery.
  - User review: auth UX, navigation, and mobile baseline.
- **Checkpoint 2: Guild onboarding and discovery**
  - Scope: create guild, search guilds, apply without share code, invite convenience join, approval queue.
  - Validate: pending/approved/rejected/withdrawn application states.
  - User review: onboarding clarity and guild discovery/apply flow.
- **Checkpoint 3: Membership lifecycle and role controls**
  - Scope: leader-only kick, member leave, reapply to same/other guild, role guardrails.
  - Validate: permission matrix and membership state transitions with role test accounts.
  - User review: safety and correctness of membership controls.
- **Checkpoint 4: Scheduling engine and event lifecycle**
  - Scope: recurring/one-off schedules, UTC storage, local timezone rendering, event cancellation deleting RSVPs.
  - Validate: timezone conversions, DST behavior, cancellation side effects.
  - User review: event UX and schedule correctness.
- **Checkpoint 5: Attendance and roster workflows**
  - Scope: RSVP flows, leader actual-attendance marking, class/gear/garmoth profile workflows.
  - Validate: multi-user attendance behavior and roster update integrity.
  - User review: daily usability for members/leaders.
- **Checkpoint 6: Discord linkage, deployment scripts, and final E2E**
  - Scope: optional Discord connect/manual Discord ID, deploy scripts, docs/runbooks.
  - Validate: complete end-to-end flows and deploy commands targeting `jacobroblox-3f9f0`.
  - User review: release readiness and final MVP acceptance.

### Continuous Validation Rule

- Build and validate each implementation step and each milestone level; do not defer testing to the end.
- If any validation step fails, fix and re-run until clean before requesting checkpoint approval.

### Test Account Conventions (MVP)

- Primary full-flow account:
  - `bvelasquez@tahelpya.com` (existing test user for baseline flow validation).
- Role-based test identities:
  - Guild leader: `guild-leader01@tahelpya.com`
  - Guild officer: `guild-officier01@tahelpya.com`
  - Guild members pattern: `guild-member01@tahelpya.com`, `guild-member02@tahelpya.com`, ... `guild-memberNN@tahelpya.com`
- Use these accounts to validate role permissions and multi-user guild behaviors:
  - leader-only actions (kick, schedule management),
  - officer permissions (approvals/cancel where allowed),
  - member permissions (RSVP, leave guild, apply/reapply).
- Since `tahelpya.com` aliases route to the main mailbox, test account creation/reset can scale without introducing additional identity providers.
- Deploy targets:
  - Firebase Hosting for web,
  - Firebase Functions for REST API,
  - Firestore rules/index deployment.
- Add runbooks in `[/docs/deploy.md](/docs/deploy.md)` and `[/docs/env.md](/docs/env.md)`.

### Required npm Script Surface (MVP)

- Define scripts for local run and explicit deploy operations:
  - `dev` -> start Vite on port `3056`.
  - `build` -> production build for web and API artifacts.
  - `deploy:hosting` -> deploy Firebase Hosting to `jacobroblox-3f9f0`.
  - `deploy:functions` -> deploy Firebase Functions to `jacobroblox-3f9f0`.
  - `deploy:rules` -> deploy Firestore rules/indexes to `jacobroblox-3f9f0`.
  - `deploy:all` -> deploy hosting + functions + rules/indexes to `jacobroblox-3f9f0`.
- Scripts must always pass explicit project flag (`--project jacobroblox-3f9f0`) and never depend on implicit active project state.

### Firebase Deployment Guardrail (Mandatory)

- Firebase project for this app is fixed to: `jacobroblox-3f9f0`.
- All deployment commands must explicitly set this project (do not rely on whichever project is currently active).
- In deployment docs and scripts, prefer explicit project scoping, e.g.:
  - `firebase use jacobroblox-3f9f0` before deploy flows.
  - `firebase deploy --project jacobroblox-3f9f0` for hosting/functions/firestore artifacts.
- Treat deploying to any other Firebase project as a misconfiguration that should fail fast.

