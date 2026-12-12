import { createHash, randomBytes, scrypt, timingSafeEqual } from 'node:crypto'
import { Router, type Request, type Response } from 'express'
import { rateLimit } from 'express-rate-limit'
import { parse } from 'cookie'
import { Schema, type Connection, type Types } from 'mongoose'
import { z } from 'zod'

const credentials = z.strictObject({
  email: z.string().trim().toLowerCase().max(254).pipe(z.email()),
  password: z.string().min(12).max(128),
})
const cookie = 'br_session'
const lifetime = 12 * 60 * 60 * 1000
const options = {
  httpOnly: true, sameSite: 'strict' as const, path: '/api/v1/dashboard',
  secure: process.env.NODE_ENV === 'production',
}

function derive(password: string, salt: string) {
  return new Promise<Buffer>((resolve, reject) => {
    scrypt(password, salt, 64, { N: 131072, r: 8, p: 1, maxmem: 192 * 1024 * 1024 },
      (err, key) => err ? reject(err) : resolve(key))
  })
}

function digest(token: string) {
  return createHash('sha256').update(token).digest('hex')
}

const accounts = new Schema({
  email: { type: String, required: true, unique: true },
  salt: { type: String, required: true },
  hash: { type: String, required: true },
})
const sessions = new Schema({
  digest: { type: String, required: true, unique: true },
  owner: { type: Schema.Types.ObjectId, required: true },
  expiresAt: { type: Date, required: true, expires: 0 },
})

export async function authRouter(db: Connection) {
  const Account = db.model('Account', accounts)
  const Session = db.model('Session', sessions)
  await Promise.all([Account.init(), Session.init()])
  const router = Router()
  const limit = rateLimit({ windowMs: 60000, limit: 15, message: { error: 'Please wait a minute and retry.' } })
  const current = (req: Request) => digest(parse(req.headers.cookie ?? '')[cookie] ?? '')

  async function signIn(req: Request, res: Response, account: { _id: Types.ObjectId, email: string }) {
    const token = randomBytes(32).toString('hex')
    await Session.deleteOne({ digest: current(req) })
    await Session.create({ digest: digest(token), owner: account._id, expiresAt: new Date(Date.now() + lifetime) })
    res.cookie(cookie, token, { ...options, maxAge: lifetime }).json({ email: account.email })
  }

  router.post(['/register', '/login'], limit, async (req, res) => {
    const input = credentials.safeParse(req.body)
    if (!input.success) return res.status(400).json({ error: 'Enter a valid email and a 12–128 character password.' })
    const { email, password } = input.data
    if (req.path === '/register') {
      const salt = randomBytes(16).toString('hex')
      const hash = (await derive(password, salt)).toString('hex')
      try {
        const account = await Account.create({ email, salt, hash })
        return await signIn(req, res, account)
      } catch (err) {
        if (err instanceof Error && 'code' in err && err.code === 11000) {
          return res.status(409).json({ error: 'Email already registered. Sign in instead.' })
        }
        throw err
      }
    }
    const account = await Account.findOne({ email }).lean()
    const actual = await derive(password, account?.salt ?? '0'.repeat(32))
    if (!account || !timingSafeEqual(actual, Buffer.from(account.hash, 'hex'))) {
      return res.status(401).json({ error: 'Incorrect email or password.' })
    }
    await signIn(req, res, account)
  })

  router.post('/logout', async (req, res) => {
    await Session.deleteOne({ digest: current(req) })
    res.clearCookie(cookie, options).json({ signedOut: true })
  })

  router.use(async (req, res, next) => {
    // MongoDB TTL deletion runs asynchronously. Always enforce expiry at read time.
    const session = await Session.findOne({ digest: current(req), expiresAt: { $gt: new Date() } }).lean()
    const account = session && await Account.findById(session.owner).select('email').lean()
    if (!account) return res.status(401).json({ error: 'Sign in to continue.' })
    res.locals.owner = account._id
    res.locals.email = account.email
    next()
  })
  router.get('/me', (_req, res) => { res.json({ email: res.locals.email }) })
  return router
}
