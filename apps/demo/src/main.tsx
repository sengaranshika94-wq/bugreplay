import { StrictMode, useCallback, useEffect, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { BugReplay, type ReplayEvent } from '@bugreplay/browser'
import './style.css'

const labels = {
  runtime: 'Runtime error',
  rejection: 'Promise rejection',
  manual: 'Manual exception',
}

const paths = {
  runtime: 'M12 3 2 21h20L12 3Zm0 7v4m0 3v.1',
  rejection: 'M8 5 2 12l6 7m8-14 6 7-6 7M14 3l-4 18',
  manual: 'M9 4h6M12 4v8m-4-3 4 4 4-4M4 12v8h16v-8',
  pulse: 'M2 12h5l3-9 4 18 3-9h5',
  terminal: 'M4 6l6 6-6 6m9 0h7',
  clear: 'M3 6h18M9 6V3h6v3M6 6l1 15h10l1-15M10 10v7m4-7v7',
  arrow: 'M5 12h14m-6-6 6 6-6 6',
  lock: 'M5 10h14v11H5zM8 10V7a4 4 0 0 1 8 0v3',
}

function Icon({ name }: { name: keyof typeof paths }) {
  return <svg width="20" height="20" viewBox="0 0 24 24" fill="none"
    stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"
    aria-hidden="true"><path d={paths[name]} /></svg>
}

// Track identities, never match on message text or inspect unrelated errors.
const examples = new WeakSet<Error>()
function synthetic(error: Error) {
  examples.add(error)
  return error
}

const triggers = [
  {
    type: 'runtime', detail: 'Throw an uncaught TypeError',
    run: () => { window.setTimeout(() => { throw synthetic(new TypeError('Demo cart is undefined')) }, 0) },
  },
  {
    type: 'rejection', detail: 'Reject an unhandled promise',
    run: () => { void Promise.reject(synthetic(new Error('Demo order failed to load'))) },
  },
  {
    type: 'manual', detail: 'Call captureException()',
    run: () => BugReplay.captureException(synthetic(new RangeError('Demo quantity is out of range'))),
  },
] as const

const publicKey = import.meta.env.DEV && import.meta.env.VITE_BUGREPLAY_KEY

function SendEvent({ event }: { event: ReplayEvent }) {
  const [status, setStatus] = useState<'ready' | 'sending' | 'saved' | 'failed'>('ready')
  async function send() {
    setStatus('sending')
    try {
      const response = await fetch('/api/v1/events', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-BugReplay-Key': publicKey },
        credentials: 'omit',
        redirect: 'error',
        signal: AbortSignal.timeout(10000),
        body: JSON.stringify({ schemaVersion: 1, event }),
      })
      const result = await response.json()
      setStatus(response.ok && result.id === event.id ? 'saved' : 'failed')
    } catch {
      setStatus('failed')
    }
  }
  return <button className="send" disabled={status === 'sending' || status === 'saved'} onClick={send}>
    {{ ready: 'Send to local API', sending: 'Sending…', saved: 'Saved locally', failed: 'Send failed · Retry' }[status]}
  </button>
}

function EventRow({ event }: { event: ReplayEvent }) {
  return <details>
    <summary>
      <span className={event.type}><Icon name={event.type} /></span>
      <div><strong>{labels[event.type]}</strong><small>{event.errorType} · {event.message}</small></div>
      <time>{event.timestamp.slice(11, 23)} UTC</time>
    </summary>
    <article>
      <b>Event ID</b> {event.id}<br />
      <b>Timestamp</b> {event.timestamp}<br />
      <b>Environment</b> {event.environment} · {event.release}
      <pre>{event.stack || 'Stack trace unavailable'}</pre>
      {publicKey && <SendEvent event={event} />}
    </article>
  </details>
}

function App() {
  const [active, setActive] = useState(false)
  const [events, setEvents] = useState<ReplayEvent[]>([])
  const start = useCallback(() => {
    setActive(BugReplay.init({
      environment: 'development',
      release: '0.1.0',
      shouldCapture: value => value instanceof Error && examples.delete(value),
      onEvent: event => setEvents(previous => [event, ...previous].slice(0, 50)),
    }))
  }, [])

  useEffect(() => {
    start()
    return BugReplay.destroy
  }, [start])

  function stop() {
    BugReplay.destroy()
    setActive(false)
  }

  return <>
    <header><nav>
      <span className="logo"><Icon name="pulse" /></span>BugReplay
      <code>browser SDK v0.1.0</code>
    </nav></header>
    <main>
      <h1>SDK playground</h1>
      <p>Trigger synthetic errors and inspect what the browser SDK captures.</p>
      <div className="layout">
        <aside>
          <section className="controls">
            <h2>Browser SDK <em className={active ? 'active' : ''}>{active ? 'Listening' : 'Stopped'}</em></h2>
            <button className={active ? 'stop' : 'start'} onClick={active ? stop : start}>
              {active ? 'Destroy SDK' : 'Initialize SDK'}
            </button>
          </section>
          <section className="controls">
            <h2>Trigger an event</h2>
            {triggers.map(({ type, detail, run }) =>
              <button className="trigger" key={type} onClick={run} disabled={!active}>
                <span className={type}><Icon name={type} /></span>
                <div>{labels[type]}<small>{detail}</small></div>
                <Icon name="arrow" />
              </button>)}
          </section>
        </aside>
        <section className="inspector">
          <h2><Icon name="terminal" /> Event inspector <output>{events.length}</output>
            <button disabled={!events.length} onClick={() => setEvents([])}><Icon name="clear" /> Clear</button>
          </h2>
          {events.length ? <div className="feed">{events.map(event =>
            <EventRow event={event} key={event.id} />)}</div> :
            <div className="empty">
              <span><Icon name="pulse" /></span>
              <strong>{active ? 'Waiting for events' : 'SDK stopped'}</strong>
              {active ? 'Trigger an event to see its details here.' : 'Initialize the SDK to start capturing events.'}
            </div>}
          <footer><Icon name="lock" /> {publicKey
            ? 'Manual upload only · Clear removes browser entries only'
            : 'Local only · Last 50 events held in memory'}</footer>
        </section>
      </div>
    </main>
  </>
}

createRoot(document.getElementById('root')!).render(<StrictMode><App /></StrictMode>)
