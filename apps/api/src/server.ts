import mongoose from 'mongoose'
import { z } from 'zod'
import { createApp } from './app.js'
import { createStore } from './store.js'
import { dashboard, isProjectKey } from './projects.js'

const config = z.object({
  MONGODB_URI: z.string().regex(/^mongodb(\+srv)?:\/\//),
  PROJECT_ID: z.string().regex(/^[a-zA-Z0-9_-]{1,64}$/).optional(),
  VITE_BUGREPLAY_KEY: z.string().regex(/^br_public_[a-zA-Z0-9_-]{12,128}$/).optional(),
}).safeParse(process.env)

if (!config.success) {
  console.error('Invalid configuration. Check MONGODB_URI, PROJECT_ID and VITE_BUGREPLAY_KEY.')
  process.exit(1)
}

const { MONGODB_URI, PROJECT_ID, VITE_BUGREPLAY_KEY } = config.data
try {
  const db = await mongoose.createConnection(MONGODB_URI, { serverSelectionTimeoutMS: 5000 }).asPromise()
  const store = await createStore(db, PROJECT_ID ?? 'demo')
  // A rotated project key in an old demo .env must never fall back to legacy writes.
  const legacyKey = VITE_BUGREPLAY_KEY && !isProjectKey(VITE_BUGREPLAY_KEY) ? VITE_BUGREPLAY_KEY : ''
  const app = createApp(legacyKey, store, await dashboard(db))
  const server = app.listen(4100, '127.0.0.1', error => {
    if (error) {
      console.error('Cannot bind local port 4100.')
      process.exitCode = 1
      void db.close()
      return
    }
    console.log('BugReplay API listening on http://127.0.0.1:4100')
  })
  const shutdown = () => server.close(() => { void db.close() })
  process.once('SIGINT', shutdown)
  process.once('SIGTERM', shutdown)
} catch {
  console.error('Cannot prepare event storage. Check the MongoDB connection and indexes.')
  await mongoose.disconnect()
  process.exitCode = 1
}
