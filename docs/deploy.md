# Deployment and Local Runbook

## Local Development

1. Install dependencies:
   - `npm install`
2. Start API (optional for local proxy):
   - `npm run dev:api`
3. Start Vite app on required port:
   - `npm run dev`
4. Open:
   - `http://localhost:3056`

## Validation Commands

- `npm run lint`
- `npm run typecheck`
- `npm run test`
- `npm run build`

## Firebase Deploy (explicit project required)

- Hosting:
  - `npm run deploy:hosting`
- Functions:
  - `npm run deploy:functions`
- Firestore rules/indexes:
  - `npm run deploy:rules`
- Full deploy:
  - `npm run deploy:all`

All scripts pass `--project jacobroblox-3f9f0`.
