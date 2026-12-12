export interface ReplayEvent {
  id: string
  timestamp: string
  type: 'runtime' | 'rejection' | 'manual'
  errorType: string
  message: string
  stack?: string
  environment: string
  release: string
}

export interface BugReplayConfig {
  environment: string
  release: string
  shouldCapture?: (value: unknown) => boolean
  onEvent: (event: ReplayEvent) => void
}

let config: BugReplayConfig | undefined
let target: Window | undefined
let sequence = 0
let reporting = false

function normalize(value: unknown) {
  if (value instanceof Error) {
    return {
      errorType: value.name || 'Error',
      message: value.message,
      stack: value.stack,
    }
  }
  // Never serialize arbitrary objects or call user-defined toString methods.
  return {
    errorType: 'NonError',
    message: typeof value === 'string' ? value : 'Non-Error value',
  }
}

function report(type: ReplayEvent['type'], value: unknown) {
  if (!config || reporting) return
  reporting = true
  try {
    const { environment, release, onEvent, shouldCapture } = config
    if (shouldCapture && shouldCapture(value) !== true) return
    const id = globalThis.crypto?.randomUUID?.() ?? `local-${Date.now()}-${++sequence}`
    const result = onEvent({
      id, type, environment, release,
      timestamp: new Date().toISOString(),
      ...normalize(value),
    })
    // An async observer rejection must not become another captured rejection.
    void Promise.resolve(result).catch(() => {})
  } catch {
    // A broken observer or hostile Error getter must not affect the host.
  } finally {
    reporting = false
  }
}

function onError(event: ErrorEvent) {
  if (typeof event.message === 'string') {
    report('runtime', event.error ?? event.message)
  }
}

function onRejection(event: PromiseRejectionEvent) {
  report('rejection', event.reason)
}

function destroy() {
  config = undefined
  const previous = target
  target = undefined
  if (!previous) return
  // Attempt both removals even if a host shim fails.
  try { previous.removeEventListener('error', onError) } catch {}
  try { previous.removeEventListener('unhandledrejection', onRejection) } catch {}
}

function init(options: BugReplayConfig): boolean {
  try {
    if (typeof window === 'undefined' || typeof options?.onEvent !== 'function' ||
        typeof options.environment !== 'string' || typeof options.release !== 'string') {
      return false
    }
    if (target !== window) {
      destroy()
      target = window
      target.addEventListener('error', onError)
      target.addEventListener('unhandledrejection', onRejection)
    }
    config = { ...options }
    return true
  } catch {
    destroy()
    return false
  }
}

export const BugReplay = {
  init,
  captureException(error: unknown) {
    report('manual', error)
  },
  destroy,
}
