import { Schema, type Connection } from 'mongoose'
import type { ReplayEvent } from '@bugreplay/shared'

export type EventStore = (event: ReplayEvent) => Promise<boolean>

const schema = new Schema({
  projectId: { type: String, required: true },
  schemaVersion: { type: Number, required: true },
  receivedAt: { type: Date, default: Date.now },
  event: {
    id: String, timestamp: Date, type: { type: String }, errorType: String,
    message: String, stack: String, environment: String, release: String,
  },
}, { strict: 'throw', versionKey: false })

schema.index({ projectId: 1, 'event.id': 1 }, { unique: true })

export async function createStore(db: Connection, projectId: string): Promise<EventStore> {
  const Event = db.model('ReplayEvent', schema)
  // Wait for the unique index before accepting concurrent writes.
  await Event.init()
  return async event => {
    try {
      await Event.create({ projectId, schemaVersion: 1, event })
      return true
    } catch (error) {
      if (error instanceof Error && 'code' in error && error.code === 11000) return false
      throw error
    }
  }
}
