import express, { type ErrorRequestHandler } from 'express'
import { ingestionSchema } from '@bugreplay/shared'
import type { EventStore } from './store.js'

export function createApp(projectKey: string, store: EventStore) {
  const app = express()
  app.disable('x-powered-by')
  app.post('/api/v1/events', (req, res, next) => {
    if (req.get('X-BugReplay-Key') !== projectKey) {
      return res.status(401).json({ error: 'Invalid ingestion key' })
    }
    if (!req.is('application/json')) {
      return res.status(415).json({ error: 'Expected JSON' })
    }
    next()
  }, express.json({ limit: '64kb', inflate: false }), async (req, res) => {
    const parsed = ingestionSchema.safeParse(req.body)
    if (!parsed.success) return res.status(400).json({ error: 'Invalid event' })

    try {
      const created = await store(parsed.data.event)
      return res.status(created ? 201 : 200).json({ id: parsed.data.event.id, created })
    } catch {
      return res.status(503).json({ error: 'Storage unavailable' })
    }
  })

  const handleError: ErrorRequestHandler = (err, _req, res, _next) => {
    const status = [400, 413, 415].includes(err?.status) ? err.status : 500
    res.status(status).json({ error: 'Request rejected' })
  }
  app.use(handleError)
  app.use((_req, res) => { res.status(404).json({ error: 'Not found' }) })
  return app
}
