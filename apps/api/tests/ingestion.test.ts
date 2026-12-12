import { expect, test } from 'vitest'
import { MongoMemoryServer } from 'mongodb-memory-server-core'
import mongoose from 'mongoose'
import request from 'supertest'
import { createApp } from '../src/app.js'
import { createStore } from '../src/store.js'

const key = 'br_public_test_project'
const endpoint = '/api/v1/events'
const event = {
  id: crypto.randomUUID(), timestamp: new Date().toISOString(), type: 'runtime',
  message: 'Synthetic failure', errorType: 'TypeError', stack: 'Synthetic stack',
  environment: 'test', release: '1.0.0',
} as const
const body = { schemaVersion: 1, event }
const client = request(createApp(key, async () => true))
const send = () => client.post(endpoint).set('X-BugReplay-Key', key)

test('requires a valid key and exposes no read endpoint', async () => {
  await client.post(endpoint).send(body).expect(401)
  await client.post(endpoint).set('X-BugReplay-Key', 'wrong').send(body).expect(401)
  await client.get(endpoint).set('X-BugReplay-Key', key).expect(404)
})

test.each([
  { ...body, projectId: 'other' },
  { ...body, schemaVersion: 2 },
  ...[{ type: 'invalid' }, { id: 'invalid' }, { timestamp: 'invalid' },
    { message: 'x'.repeat(2049) }, { stack: 'x'.repeat(16385) },
    { cookies: 'sensitive' }, { environment: '  ' }, { release: 2 },
  ].map(fields => ({ ...body, event: { ...event, ...fields } })),
])('rejects invalid input without echoing it %#', async input => {
  await send().send(input).expect(400, { error: 'Invalid event' })
})

test('rejects malformed, non-JSON and oversized bodies', async () => {
  await send().type('json').send('{').expect(400)
  await send().type('text').send('wrong type').expect(415)
  await send().send({ data: 'x'.repeat(65536) }).expect(413)
})

test('keeps storage failures private', async () => {
  const app = createApp(key, async () => { throw new Error('sensitive') })
  await request(app).post(endpoint).set('X-BugReplay-Key', key).send(body)
    .expect(503, { error: 'Storage unavailable' })
})

test.each(['runtime', 'manual', 'rejection'])('accepts %s without a stack', async type => {
  const payload = { ...event, stack: undefined, type }
  await send().send({ ...body, event: payload }).expect(201, { id: event.id, created: true })
})

test('MongoDB persists once per project and preserves the first event', { timeout: 900000 }, async ({ onTestFinished }) => {
  const mongo = await MongoMemoryServer.create()
  onTestFinished(async () => { await mongo.stop() })
  const db = await mongoose.createConnection(mongo.getUri()).asPromise()
  onTestFinished(async () => { await db.close() })
  const store = await createStore(db, 'alpha')
  const api = request(createApp(key, store))
  const submit = () => api.post(endpoint).set('X-BugReplay-Key', key).send(body)
  const results = await Promise.all([submit(), submit()])
  expect(results.map(r => r.status).sort()).toEqual([200, 201])
  await api.post(endpoint).set('X-BugReplay-Key', key)
    .send({ ...body, event: { ...event, message: 'changed' } }).expect(200)
  const collection = db.collection('replayevents')
  expect(await collection.countDocuments()).toBe(1)
  const saved = await collection.findOne({ projectId: 'alpha' })
  expect(saved).toMatchObject({
    schemaVersion: 1, receivedAt: expect.any(Date),
    event: { ...event, timestamp: new Date(event.timestamp) },
  })
  expect(JSON.stringify(saved)).not.toContain(key)
  const otherStore = await createStore(db, 'beta')
  expect(await otherStore(event)).toBe(true)
  expect(await collection.countDocuments()).toBe(2)
})
