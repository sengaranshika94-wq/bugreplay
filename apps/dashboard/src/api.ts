import { QueryClient } from '@tanstack/react-query'
import type { ReplayEvent } from '@bugreplay/shared'

export type Project = { _id: string, name: string, key: string }
export type Report = {
  rows: { event: ReplayEvent, receivedAt: string }[]
  trend: { date: string, count: number }[]
  environments: string[]
  releases: string[]
}

export const cache = new QueryClient({
  defaultOptions: { queries: { retry: false, staleTime: 10000 } },
})

export async function api<T>(path: string, body?: object, method = body ? 'POST' : 'GET'): Promise<T> {
  const response = await fetch('/api/v1/dashboard' + path, {
    method,
    headers: { 'X-BugReplay-Dashboard': '1', 'Content-Type': 'application/json' },
    body: body && JSON.stringify(body),
  })
  if (response.status === 401 && path !== '/login') {
    cache.removeQueries({ predicate: query => query.queryKey[0] !== 'me' })
    if (path === '/me') return null as T
    cache.setQueryData(['me'], null)
  }
  const data = await response.json().catch(() => null)
  if (!response.ok || !data) throw new Error(data?.error ?? 'API unavailable. Check that the server is running.')
  return data
}

export async function sendExample(key: string) {
  const event: ReplayEvent = {
    id: crypto.randomUUID(), timestamp: new Date().toISOString(), type: 'manual',
    message: 'Demo cart is empty', errorType: 'RangeError',
    environment: 'development', release: '1.0.0', stack: new RangeError('Demo cart is empty').stack,
  }
  const response = await fetch('/api/v1/events', {
    method: 'POST', credentials: 'omit', headers: { 'Content-Type': 'application/json', 'X-BugReplay-Key': key },
    body: JSON.stringify({ schemaVersion: 1, event }),
  })
  if (!response.ok) throw new Error('Could not send example. Refresh the project key and retry.')
}
