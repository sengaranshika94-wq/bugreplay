import { z } from 'zod'

// Strict allowlists reject unexpected fields instead of silently storing them.
export const eventSchema = z.strictObject({
  id: z.union([z.uuid(), z.string().regex(/^local-\d{1,16}-\d{1,16}$/)]),
  timestamp: z.iso.datetime(),
  type: z.enum(['runtime', 'rejection', 'manual']),
  errorType: z.string().min(1).max(128),
  message: z.string().max(2048),
  stack: z.string().max(16384).optional(),
  environment: z.string().trim().min(1).max(64),
  release: z.string().trim().min(1).max(128),
})

export type ReplayEvent = z.infer<typeof eventSchema>

export const ingestionSchema = z.strictObject({
  schemaVersion: z.literal(1),
  event: eventSchema,
})
