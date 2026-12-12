import { expect, test } from 'vitest'
import { MongoMemoryServer } from 'mongodb-memory-server-core'
import mongoose from 'mongoose'
import request from 'supertest'
import { createApp } from '../src/app.js'
import { createStore } from '../src/store.js'
import { dashboard } from '../src/projects.js'

test('MongoDB enforces authentication, ownership and write-only key rotation', { timeout: 900000 }, async ({ onTestFinished }) => {
  const mongo = await MongoMemoryServer.create()
  onTestFinished(async () => { await mongo.stop() })
  const db = await mongoose.createConnection(mongo.getUri()).asPromise()
  onTestFinished(async () => { await db.close() })
  const app = createApp('legacy', await createStore(db, 'demo'), await dashboard(db))
  const root = '/api/v1/dashboard'
  const agent = () => request.agent(app).set('X-BugReplay-Dashboard', '1')
  const alice = agent()
  const bob = agent()
  const credentials = { email: 'Alice@example.test', password: 'synthetic-example-321' }
  const projects = root + '/projects'
  await request(app).get(projects).expect(403)
  await alice.get(projects).expect(401)
  await alice.post(root + '/register').send({ ...credentials, password: 'short' }).expect(400)
  const registration = await alice.post(root + '/register').send(credentials).expect(200)
  expect(registration.headers['set-cookie']?.[0]).toMatch(/HttpOnly.*SameSite=Strict/)
  expect(registration.body).toEqual({ email: 'alice@example.test' })
  await bob.post(root + '/register').send({ ...credentials, email: 'alice@example.test' }).expect(409)
  await bob.post(root + '/register').send({ ...credentials, email: 'bob@example.test' }).expect(200)
  await alice.post(projects).send({ name: '  ' }).expect(400)
  const { body: project } = await alice.post(projects).send({ name: 'Shop' }).expect(201)
  const path = projects + '/' + project._id
  await bob.get(projects).expect(200, [])
  await bob.get(path + '/events').expect(404)
  await bob.patch(path).send({ name: 'Other' }).expect(404)
  await bob.post(path + '/rotate').expect(404)
  await agent().get(path + '/events').set('X-BugReplay-Key', project.key).expect(401)
  await alice.patch(path).send({ name: 'Store' }).expect(200)
  const event = { id: crypto.randomUUID(), timestamp: new Date().toISOString(), type: 'rejection',
    message: 'Synthetic', errorType: 'Error', environment: 'test', release: '1' }
  const send = (key: string) => request(app).post('/api/v1/events').set('X-BugReplay-Key', key)
    .send({ schemaVersion: 1, event })
  await send('legacy').expect(201)
  await send(project.key).expect(201)
  const { body: report } = await alice.get(path + '/events?environment=test&release=1').expect(200)
  expect(report.rows).toHaveLength(1)
  expect(report.trend).toHaveLength(7)
  expect(report.trend[6].count).toBe(1)
  expect((await alice.get(path + '/events?release=2')).body.rows).toEqual([])
  const { body: rotated } = await alice.post(path + '/rotate').expect(200)
  expect(rotated.name).toBe('Store')
  await send(project.key).expect(401)
  await send(rotated.key).expect(200)
  const cookie = registration.headers['set-cookie']![0]!.split(';')[0]!
  await alice.post(root + '/logout').expect(200)
  await agent().get(projects).set('Cookie', cookie).expect(401)
  await alice.post(root + '/login').send({ ...credentials, password: 'incorrect-example' }).expect(401)
  await alice.post(root + '/login').send(credentials).expect(200)
  expect((await alice.get(projects)).body[0].key).toBe(rotated.key)
  await db.collection('sessions').updateMany({}, { $set: { expiresAt: new Date(0) } })
  await alice.get(projects).expect(401)
})
