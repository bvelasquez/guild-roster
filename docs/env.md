# Environment Variables

## Web (`apps/web`)

- `VITE_FIREBASE_API_KEY`
- `VITE_FIREBASE_AUTH_DOMAIN` (default: `jacobroblox-3f9f0.firebaseapp.com`)
- `VITE_FIREBASE_PROJECT_ID` (default: `jacobroblox-3f9f0`)
- `VITE_FIREBASE_APP_ID`
- `VITE_API_BASE_URL` (default cloud function URL)

## API (`apps/api`)

- `GUILDMANAGER_API_PORT` (optional local dev; default `5056`)

## Shared Firebase Project Rule

All deploy/local flows must explicitly target project:

- `jacobroblox-3f9f0`

Never rely on implicit active project state for deployments.
