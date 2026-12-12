# BugReplay

BugReplay is a self-hostable debugging project. Phase 1 lets developers reproduce three synthetic failures and inspect browser evidence locally.

## Run locally

Use Node.js 22.12+ and npm. Run these commands from the repository root. On Windows use npm.cmd if PowerShell blocks npm.ps1.

```sh
npm ci
npm run dev
```

Open the URL Vite prints. Trigger a runtime error, promise rejection or manual exception. Expand a row to see its ID, timestamp, environment, release and available stack. Browser console errors are expected because the SDK leaves browser behavior intact. Destroy stops capture, Initialize restarts it and Clear discards displayed events.

## Verify

```sh
npm test
npm run test:browser
npm run typecheck
npm run build
```

Vitest uses EventTarget to test the listener lifecycle without a DOM dependency. Playwright needs installed Google Chrome and checks real error delivery, filtering, restart and absence of example text in network traffic. The build emits SDK JavaScript and declarations plus a static demo.

## Architecture

- `packages/browser-sdk` owns browser listeners and typed events. It has no React or runtime dependencies.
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

## Privacy and limits

Only Error objects created by the demo buttons enter its inspector. A WeakSet checks identity once before normalization, so matching text alone cannot pass. Reload clears memory. The SDK has no network transport, persistent storage or automatic console logger. Vite console forwarding is disabled.

Messages and stacks can contain sensitive data and source URLs. There is no automatic redaction, consent management or deletion service. Use synthetic examples only. Cross-origin scripts may omit details. No project keys, backend, grouping, dashboard, AI or replay are implemented in Phase 1.

Next, validate a small versioned event contract at an ingestion API and persist accepted events in MongoDB. See the [roadmap](docs/ROADMAP.md).
