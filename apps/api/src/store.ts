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
schema.index({ projectId: 1, receivedAt: -1, _id: -1 })

export const eventModel = (db: Connection) => db.model('ReplayEvent', schema)

export async function createStore(db: Connection, projectId: string): Promise<EventStore> {
  const Event = eventModel(db)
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
