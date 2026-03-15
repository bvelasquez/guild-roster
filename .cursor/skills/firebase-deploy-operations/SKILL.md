---
name: firebase-deploy-operations
description: Standardizes Firebase deploy and verification procedures with explicit project targeting for hosting, functions, and firestore assets. Use for deploy readiness and release operations.
---

# Firebase Deploy Operations

## Rules

- Always deploy with `--project jacobroblox-3f9f0`.
- Never assume active CLI project state is correct.
- Keep shared-project naming prefix `guildmanager-` in artifacts.

## Commands

- `npm run deploy:hosting`
- `npm run deploy:functions`
- `npm run deploy:rules`
- `npm run deploy:all`

## Verification

- Confirm deploy command success.
- Smoke-test app routes and auth session endpoint.
