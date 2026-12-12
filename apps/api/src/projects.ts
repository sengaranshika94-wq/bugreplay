import { randomBytes } from 'node:crypto'
import express from 'express'
import { Schema, type Connection } from 'mongoose'
import { z } from 'zod'
import { authRouter } from './auth.js'
import { createStore, eventModel } from './store.js'

const projects = new Schema({
  name: { type: String, required: true },
  owner: { type: Schema.Types.ObjectId, required: true, index: true },
  key: { type: String, required: true, unique: true },
}, { timestamps: true })
const key = () => 'br_public_prj_' + randomBytes(24).toString('hex')
export const isProjectKey = (value: string) => /^br_public_prj_[a-f0-9]{48}$/.test(value)
const nameInput = z.strictObject({ name: z.string().trim().min(1).max(80) })
const fields = '_id name key'
const scope = (id: string) => 'project:' + id

export async function dashboard(db: Connection) {
  const Project = db.model('Project', projects)
  const Event = eventModel(db)
  await Promise.all([Project.init(), Event.init()])
  const router = express.Router()
  router.use((req, res, next) => {
    res.set('Cache-Control', 'no-store')
    // Dedicated same-origin client. No credentialed CORS or simple form submissions.
    if (req.get('X-BugReplay-Dashboard') !== '1' ||
        (req.get('Sec-Fetch-Site') && req.get('Sec-Fetch-Site') !== 'same-origin')) {
      return res.status(403).json({ error: 'Dashboard requests only.' })
    }
    next()
  })
  router.use(express.json({ limit: '4kb', inflate: false }))
  router.use(await authRouter(db))
  router.get('/projects', async (_req, res) => {
    res.json(await Project.find({ owner: res.locals.owner }).select(fields).sort({ createdAt: -1 }).lean())
  })
  router.post('/projects', async (req, res) => {
    const input = nameInput.safeParse(req.body)
    if (!input.success) return res.status(400).json({ error: 'Enter a project name up to 80 characters.' })
    const project = await Project.create({ owner: res.locals.owner, name: input.data.name, key: key() })
    res.status(201).json({ _id: project.id, name: project.name, key: project.key })
  })

  // Every project operation goes through the same ownership check.
  router.use('/projects/:id', async (req, res, next) => {
    const id = req.params.id
    const project = /^[a-f0-9]{24}$/.test(id)
      ? await Project.findOne({ _id: id, owner: res.locals.owner }) : null
    if (!project) return res.status(404).json({ error: 'Project not found.' })
    res.locals.project = project
    next()
  })
  router.patch('/projects/:id', async (req, res) => {
    const input = nameInput.safeParse(req.body)
    if (!input.success) return res.status(400).json({ error: 'Invalid project name.' })
    const project = res.locals.project
    project.name = input.data.name
    await project.save()
    res.json({ _id: project.id, name: project.name, key: project.key })
  })
  router.post('/projects/:id/rotate', async (_req, res) => {
    const project = res.locals.project
    project.key = key()
    await project.save()
    res.json({ _id: project.id, name: project.name, key: project.key })
  })
  router.get('/projects/:id/events', async (req, res) => {
    const projectId = scope(res.locals.project.id)
    const filters = z.strictObject({
      environment: z.string().min(1).max(64).optional(),
      release: z.string().min(1).max(128).optional(),
    }).safeParse(req.query)
    if (!filters.success) return res.status(400).json({ error: 'Invalid filters.' })
    const { environment, release } = filters.data
    const match = { projectId, ...(environment && { 'event.environment': environment }),
      ...(release && { 'event.release': release }) }
    const day = 86400000
    const start = Math.floor(Date.now() / day) * day - 6 * day
    const [rows, totals, environments, releases] = await Promise.all([
      Event.find(match).sort({ receivedAt: -1, _id: -1 }).limit(50).select('event receivedAt -_id').lean(),
      Event.aggregate<{ _id: string, count: number }>([
        { $match: { ...match, receivedAt: { $gte: new Date(start) } } },
        { $group: { _id: { $dateToString: { format: '%Y-%m-%d', date: '$receivedAt' } }, count: { $sum: 1 } } },
      ]),
      Event.distinct('event.environment', { projectId }),
      Event.distinct('event.release', { projectId }),
    ])
    const trend = Array.from({ length: 7 }, (_, i) => {
      const date = new Date(start + i * day).toISOString().slice(0, 10)
      return { date, count: totals.find(t => t._id === date)?.count ?? 0 }
    })
    res.json({ rows, trend, environments, releases })
  })

  async function resolve(key: string) {
    if (!isProjectKey(key)) return
    const project = await Project.findOne({ key }).select('_id').lean()
    if (project) return createStore(db, scope(String(project._id)))
  }
  return { router, resolve }
}
