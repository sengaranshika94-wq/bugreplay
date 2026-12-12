# BugReplay

BugReplay is a self-hostable debugging project. Trigger synthetic failures in a React playground, inspect browser evidence and explore individual events in a private project dashboard.

## Try the dashboard

Install dependencies with `npm ci` using Node.js 22.12 or later. Start MongoDB and copy the environment template as described under [local ingestion](#optional-local-ingestion). If you only need the dashboard, only `MONGODB_URI` is required in the root `.env`.

1. Run `npm run api` from the repository root. Wait for the API to listen on port 4100.
2. Run `npm run dashboard` in another terminal and open [the dashboard](http://127.0.0.1:5180).
3. Choose **Create an account**. Use a test email address and a unique password of 12–128 characters. Email delivery and verification are outside this milestone.
4. Create a project, then click **Send test event**. This stores one synthetic example through the public ingestion endpoint. Expand its row to inspect the stack.
5. To connect the playground, copy the project's key from **Settings** into `VITE_BUGREPLAY_KEY` in the root `.env`. Restart `npm run dev`, trigger an error and click **Send to local API**. Use **Refresh** on the dashboard.

The original Phase 2 key and project ID write to an unowned collection of events. Those events stay separate because the server has no evidence of who owns them. Dashboard project keys start with `br_public_prj_` and use the project stored in MongoDB. Rotating a key in Settings invalidates the previous key for new requests. Update your demo configuration afterward.

See [Phase 3 design notes](docs/PHASE_3.md) for authentication, API boundaries, filters and trade-offs.

## Run locally

Use Node.js 22.12+ and npm. Run these commands from the repository root. On Windows use npm.cmd if PowerShell blocks npm.ps1.

```sh
npm ci
npm run dev
```

Open the URL Vite prints. Trigger a runtime error, promise rejection or manual exception. Expand a row to see its ID, timestamp, environment, release and available stack. Browser console errors are expected because the SDK leaves browser behavior intact. Destroy stops capture, Initialize restarts it and Clear discards displayed events.

## Optional local ingestion

The browser works without a database. To save events, run MongoDB locally on port 27017. For example, with Docker running, use a container with a named volume bound only to loopback.

```sh
docker run -d --name bugreplay-mongo -p 127.0.0.1:27017:27017 -v bugreplay-data:/data/db mongo:8
```

Copy `.env.example` to `.env` in the repository root if you have no existing configuration. In PowerShell use `Copy-Item .env.example .env`. Keep the default URI for local testing. Run `npm run api` in one terminal and restart `npm run dev` in another. The API listens on 127.0.0.1 port 4100. It needs a reachable database and a unique index before accepting events.

Expand an event and click **Send to local API**. This control is available only in development with the public key configured. Vite proxies the request to the API. A failed send keeps the original ID for a manual retry. Clear removes only the in-memory browser list. To inspect saved records with the example container, run `docker exec bugreplay-mongo mongosh bugreplay --eval "db.replayevents.find().limit(5)"`. Stop the container with `docker stop bugreplay-mongo` and resume with `docker start bugreplay-mongo`. The volume retains data across restarts.

## Verify

```sh
npm test
npm run test:browser
npm run typecheck
npm run build
```

Vitest uses EventTarget to test SDK listeners. Supertest checks the HTTP contract. The persistence test runs an isolated MongoDB process, independent of your configured database. Its first run downloads a MongoDB binary (about 882 MB on Windows). Set `MONGOMS_SYSTEM_BINARY` to an installed mongod executable to reuse it. For a quick suite without MongoDB, run `npm test -- -t "^(?!MongoDB)"`.

Playwright needs installed Google Chrome. The demo tests check browser errors, filtering, cleanup and manual uploads with simulated responses. The dashboard test uses a temporary MongoDB instance and Express server. It checks account creation, projects, ingestion, filtering, key rotation and logout. The build emits the shared contract, SDK, static demo, dashboard and Node API.

## Architecture

- `packages/browser-sdk` owns browser listeners and typed events. It has no React or runtime dependencies.
- `packages/shared` defines the strict Zod schema. The SDK imports only its TypeScript type so Zod stays out of the browser bundle.
- `apps/api` separates account sessions, project authorization, Express ingestion, MongoDB persistence and startup. Database credentials stay on the server.
- `apps/dashboard` uses React, Tailwind CSS, TanStack Query and Recharts. Vite forwards API traffic to the local Express server.
- `apps/demo` imports `@bugreplay/browser` from the npm workspace. Vite resolves the source during development so SDK changes need no manual rebuild. React owns the inspector and keeps the latest 50 entries in memory.
- `docs/ROADMAP.md` tracks milestones.

## Use the workspace SDK

```ts
import { BugReplay, type ReplayEvent } from '@bugreplay/browser'

const example = new Error('Synthetic example')
const events: ReplayEvent[] = []
const active = BugReplay.init({
  environment: 'development',
  release: '0.1.0',
  shouldCapture: value => value === example,
  onEvent: event => { events.push(event) },
})
if (active) BugReplay.captureException(example)
BugReplay.destroy()
```

The package is local and unpublished. Without the optional synchronous filter the SDK accepts all window runtime errors, unhandled rejections and manual reports. Each event carries an ID, UTC timestamp, capture type, error type, message, optional stack, environment and release. Unknown objects get a generic message to avoid serializing their contents.

Initialization returns false outside a browser. Repeated calls update the observer while retaining one listener pair. Stable listener references let destroy remove both listeners, including during React Strict Mode remounts. Manual reports are ignored while stopped. Observer failures are contained so a reporting error cannot break the host. Nested synchronous reports are dropped to avoid recursion.

## Ingestion contract

Send a JSON POST to `/api/v1/events` with the public key in `X-BugReplay-Key`. The body is limited to 64 KiB. The server rejects unknown fields and unrecognized versions. For example, the demo sends this shape.

```json
{
  "schemaVersion": 1,
  "event": {
    "id": "6d70d508-6af2-491a-a9ad-f15d4a5c62a5",
    "timestamp": "2026-12-12T09:00:00.000Z",
    "type": "manual",
    "errorType": "RangeError",
    "message": "Demo quantity is out of range",
    "environment": "development",
    "release": "0.1.0"
  }
}
```

The [schema](packages/shared/src/index.ts) accepts runtime, rejection and manual events. Message length is limited to 2,048 characters and optional stack length to 16,384. The API adds a server receipt time and project ID. A unique MongoDB index on project and event ID prevents concurrent retries from overwriting the original. This protects individual writes. Grouping distinct events into issues comes later.

| Status | Meaning |
| --- | --- |
| 201 | New event stored |
| 200 | ID already stored for this project |
| 400 | Invalid JSON or schema |
| 401 | Missing or invalid public key |
| 413 / 415 | Oversized payload or unsupported media type or encoding |
| 503 | Storage unavailable |

## Privacy and limits

Only Error objects created by the demo buttons enter its inspector. A WeakSet checks identity once before normalization, so matching text alone cannot pass. Reload clears memory. The SDK has no network transport, persistent storage or automatic console logger. Vite console forwarding is disabled.

The demo sends only the selected synthetic event after a click. Messages and stacks can contain sensitive data and source URLs. Use synthetic data only. Cross-origin scripts may omit details. The schema limits structure and size but cannot remove secrets inside strings. MongoDB retains events until an operator deletes them. There is no automatic redaction, retention policy or consent management.

The public key grants write access only. Anyone with it can submit data. Never put credentials in VITE_ variables. Keep this development API on loopback. Login and registration have a local request limit. Public ingestion still lacks rate limits. Grouping, AI and replay remain future work. See the [roadmap](docs/ROADMAP.md).
