import { lazy, Suspense, useState } from 'react'
import { useMutation, useQuery } from '@tanstack/react-query'

import { Copy, KeyRound, RefreshCw, Send, TriangleAlert } from 'lucide-react'
import { api, cache, sendExample, type Project, type Report } from './api'

const Trend = lazy(() => import('./trend'))

export function Settings({ project }: { project: Project }) {
  const [copy, setCopy] = useState('Copy key')
  const update = useMutation({
    mutationFn: (name?: string) => {
      const path = '/projects/' + project._id
      return name === undefined ? api<Project>(path + '/rotate', {}) : api<Project>(path, { name }, 'PATCH')
    },
    onSuccess: async () => {
      setCopy('Copy key')
      await cache.invalidateQueries({ queryKey: ['projects'] })
    },
  })
  return <section className="panel settings">
    <h2>Project settings</h2>
    <form className="toolbar" onSubmit={e => {
      e.preventDefault()
      update.mutate(String(new FormData(e.currentTarget).get('name')))
    }}>
      <label>Project name<input required maxLength={80} name="name" defaultValue={project.name} /></label>
      <button disabled={update.isPending} className="primary">Save name</button>
    </form>
    <h3>Public ingestion key</h3>
    <p>This key accepts events only. Copy it into VITE_BUGREPLAY_KEY in the root .env file and restart the demo to send synthetic examples here.</p>
    <pre>{project.key}</pre>
    <div className="toolbar">
      <button onClick={async () => {
        try { await navigator.clipboard.writeText(project.key); setCopy('Copied') }
        catch { setCopy('Select the key above to copy') }
      }}><Copy /> {copy}</button>
      <button disabled={update.isPending} onClick={() => {
        if (confirm('Rotate this key? The old key will stop accepting events immediately.')) update.mutate(undefined)
      }}><KeyRound /> Rotate key</button>
    </div>
    {update.error && <p role="alert">{update.error.message}</p>}
    {update.isSuccess && <p role="status">Project updated.</p>}
  </section>
}

export function Overview({ project }: { project: Project }) {
  const [environment, setEnvironment] = useState('')
  const [release, setRelease] = useState('')
  const prefix = ['events', project._id]
  const report = useQuery({
    queryKey: [...prefix, environment, release],
    queryFn: () => {
      const params = new URLSearchParams()
      if (environment) params.set('environment', environment)
      if (release) params.set('release', release)
      return api<Report>('/projects/' + project._id + '/events?' + params)
    },
  })
  const example = useMutation({
    mutationFn: () => sendExample(project.key),
    onSuccess: async () => {
      setEnvironment('')
      setRelease('')
      await cache.invalidateQueries({ queryKey: prefix })
    },
  })
  const data = report.data
  return <>
    <div className="toolbar">
      <h1 className="mr-auto">Event overview</h1>
      <button onClick={() => report.refetch()} disabled={report.isFetching}><RefreshCw /> Refresh</button>
      <button onClick={() => example.mutate()} disabled={example.isPending}><Send /> Send test event</button>
    </div>
    {(report.error || example.error) && <p role="alert">{report.error?.message ?? example.error?.message}</p>}
    {report.isPending && <p>Loading events…</p>}
    {data && <>
      <section className="panel">
        <div className="toolbar">
          <div className="mr-auto"><h3>Events received</h3>
            <strong className="text-3xl">{data.trend.reduce((sum, row) => sum + row.count, 0)}</strong>
            <span className="ml-3 text-sm text-slate-500">Last 7 days · UTC</span>
          </div>
          <select aria-label="Environment" value={environment} onChange={e => setEnvironment(e.target.value)}>
            <option value="">All environments</option>{data.environments.map(v => <option key={v}>{v}</option>)}
          </select>
          <select aria-label="Release" value={release} onChange={e => setRelease(e.target.value)}>
            <option value="">All releases</option>{data.releases.map(v => <option key={v}>{v}</option>)}
          </select>
        </div>
        <Suspense fallback={<p>Loading chart…</p>}><Trend data={data.trend} /></Suspense>
      </section>
      <section className="panel">
        <h3>Recent events <span className="font-normal text-slate-500">· Latest 50</span></h3>
        {!data.rows.length && <div className="text-center py-10">
          <TriangleAlert className="mx-auto text-indigo-500 mb-3" />
          <strong>{environment || release ? 'No matching events' : 'No events yet'}</strong>
          <p>{environment || release ? 'Change the filters to see other events.' : 'Send a test event to check your project connection.'}</p>
        </div>}
        {data.rows.map(({ event, receivedAt }) => <details key={event.id}>
          <summary>
            <div className="flex-1 min-w-0"><strong>{event.errorType}</strong>
              <div className="truncate">{event.message || 'No message'}</div>
            </div>
            <span className="badge">{event.environment}</span>
            <span>{event.release}</span>
            <time>{new Date(receivedAt).toLocaleString()}</time>
          </summary>
          <p>{event.type} · Occurred {event.timestamp} · ID {event.id}</p>
          <pre>{event.stack || 'Stack trace unavailable'}</pre>
        </details>)}
      </section>
    </>}
  </>
}
