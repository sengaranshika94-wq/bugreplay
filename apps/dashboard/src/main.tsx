import { StrictMode, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { QueryClientProvider, useMutation, useQuery } from '@tanstack/react-query'
import { Activity, ArrowRight, Braces, CirclePlus, LogOut, Settings2, X } from 'lucide-react'
import { api, cache, type Project } from './api'
import { Overview, Settings } from './overview'
import './style.css'

type User = { email: string }

function Brand() {
  return <div className="flex items-center gap-2 text-xl font-bold tracking-tight">
    <span className="brand"><Activity size={22} /></span>BugReplay
  </div>
}

function Auth() {
  const [register, setRegister] = useState(false)
  const login = useMutation({
    gcTime: 0,
    mutationFn: (data: FormData) => api<User>(register ? '/register' : '/login', Object.fromEntries(data)),
    onSuccess: user => cache.setQueryData(['me'], user),
  })
  return <main className="auth">
    <section className="pitch">
      <Brand />
      <div><div className="eyebrow">ERROR MONITORING</div>
        <h1>From browser error<br />to stack trace.</h1>
        <p>See when errors arrive, narrow them down by release and inspect each event in your own workspace.</p>
      </div>
      <svg viewBox="0 0 520 175" aria-hidden="true">
        {[0, 1, 2, 3, 4, 5, 6].map(i => <path key={i} transform={'translate(0 ' + i*12 + ')'}
          d="M-4 89 C70 89 110 8 166 62 S242 82 280 27 S355 110 415 52 S500 20 525 5"
          fill="none" stroke="currentColor" strokeWidth="2" opacity={1-i*.12} />)}
      </svg>
    </section>
    <form onSubmit={e => { e.preventDefault(); login.mutate(new FormData(e.currentTarget)) }}>
      <h2>{register ? 'Create your account' : 'Welcome back'}</h2>
      <p>{register ? 'Start monitoring your first project.' : 'Sign in to your BugReplay dashboard.'}</p>
      <label>Email address<input required name="email" type="email" maxLength={254} autoComplete="email" placeholder="you@example.com" /></label>
      <label>Password<input required name="password" type="password" minLength={12} maxLength={128}
        autoComplete={register ? 'new-password' : 'current-password'} placeholder="12–128 characters" /></label>
      {login.error && <p role="alert">{login.error.message}</p>}
      <button className="primary w-full" disabled={login.isPending}>{register ? 'Create account' : 'Sign in'} <ArrowRight /></button>
      <button type="button" className="link w-full" disabled={login.isPending}
        onClick={() => { login.reset(); setRegister(!register) }}>{register ? 'Already registered? Sign in' : 'Create an account'}</button>
    </form>
  </main>
}

function Workspace({ user }: { user: User }) {
  const [selected, select] = useState('')
  const [creating, create] = useState(false)
  const [settings, configure] = useState(false)
  const projects = useQuery({ queryKey: ['projects', user.email], queryFn: () => api<Project[]>('/projects') })
  const project = projects.data?.find(p => p._id === selected) ?? projects.data?.[0]
  const add = useMutation({
    mutationFn: (name: string) => api<Project>('/projects', { name }),
    onSuccess: async p => {
      await projects.refetch()
      select(p._id)
      create(false)
      configure(false)
    },
  })
  const logout = useMutation({
    mutationFn: () => api('/logout', {}),
    onSuccess: () => {
      cache.setQueryData(['me'], null)
      cache.removeQueries({ predicate: query => query.queryKey[0] !== 'me' })
    },
  })
  return <>
    <header><nav><Brand /><span className="ml-auto truncate hidden sm:block">{user.email}</span>
      <button className="ml-auto sm:ml-0" onClick={() => logout.mutate()} disabled={logout.isPending}><LogOut /> Sign out</button>
    </nav></header>
    <main className="workspace">
      {(logout.error || projects.error) && <p role="alert">{logout.error?.message ?? projects.error?.message}</p>}
      {projects.isPending ? <p>Loading projects…</p> : projects.isError ?
        <button onClick={() => projects.refetch()}>Retry</button> : <>
        {project && <div className="toolbar">
          <select aria-label="Project" value={project._id} onChange={e => { select(e.target.value); configure(false) }}>
            {projects.data.map(p => <option key={p._id} value={p._id}>{p.name}</option>)}
          </select>
          <button onClick={() => { create(false); configure(!settings) }}><Settings2 /> {settings ? 'Overview' : 'Settings'}</button>
          <button className="primary" onClick={() => create(true)}><CirclePlus /> New project</button>
        </div>}
        {(!project || creating) ? <form className="panel setup" onSubmit={e => {
          e.preventDefault()
          add.mutate(String(new FormData(e.currentTarget).get('name')))
        }}>
          {project && <button type="button" className="float-right" aria-label="Cancel" onClick={() => create(false)}><X /></button>}
          <Braces className="text-indigo-600" size={32} />
          <h2>{project ? 'New project' : 'Create your first project'}</h2>
          <p>Each project has its own event history and public ingestion key.</p>
          <label>Project name<input name="name" maxLength={80} required placeholder="Storefront" /></label>
          {add.error && <p role="alert">{add.error.message}</p>}
          <button disabled={add.isPending} className="primary">Create project <ArrowRight /></button>
        </form> : settings ? <Settings key={project._id} project={project} /> :
          <Overview key={project._id} project={project} />}
      </>}
    </main>
  </>
}

function App() {
  const session = useQuery({ queryKey: ['me'], queryFn: () => api<User | null>('/me'), refetchInterval: 60000 })
  if (session.isPending) return <main className="setup">Checking session…</main>
  if (session.error) return <main className="setup"><p role="alert">{session.error.message}</p><button onClick={() => session.refetch()}>Retry</button></main>
  return session.data ? <Workspace key={session.data.email} user={session.data} /> : <Auth />
}

createRoot(document.getElementById('root')!).render(<StrictMode><QueryClientProvider client={cache}><App /></QueryClientProvider></StrictMode>)
