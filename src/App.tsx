import { useEffect, useRef, useState } from 'react'
import type { ChangeEvent } from 'react'
import { motion } from 'framer-motion'
import {
  Archive, BarChart3, Bell, BookOpen, CalendarDays, Check, ChevronRight, Circle, Clock3, CloudRain,
  Download, Flame, Goal, LayoutDashboard, ListTodo, Maximize2, Moon, Pause,
  Play, Plus, RotateCcw, Search, Settings2, Sparkles, Sun, Target, Trash2, Trophy,
  Upload, Users, Volume2, X, Zap,
} from 'lucide-react'
import './App.css'
import { getNotificationStatus, notify, requestNotificationPermission } from './lib/notifications'
import { localSyncAdapter } from './lib/sync'
import { buildLocalInsight, nextReviewDate, scheduleTasks } from './lib/productivity'
import { clearPersistedState, readPersistedState, writePersistedState } from './lib/storage'
import { formatLocalDate, formatLocalTime, localDateKey } from './lib/date'
import { AmbientAudioEngine } from './lib/ambient'
import { addBlockedWebsite, aiAdapterStatus, defaultFocusProfiles, integrationRegistry, removeBlockedWebsite, roomDurationSeconds } from './lib/ecosystem'
import type { FocusProfile, RoomState } from './lib/ecosystem'
import { createLocalAccount } from './lib/local-account'
import type { LocalAccount } from './lib/local-account'
import { DEFAULT_TIMER_DURATIONS, durationMinutesToSeconds, normalizeTimerDurations } from './lib/timer'
import type { TimedMode, TimerDurations } from './lib/timer'

type Theme = 'dark' | 'light'
type Mode = 'focus' | 'short' | 'long' | 'stopwatch' | 'countdown'
type FullscreenMode = 'flip' | 'ambient' | 'focus'
type View = 'home' | 'tasks' | 'planner' | 'calendar' | 'goals' | 'habits' | 'analytics' | 'study' | 'notes' | 'ambient' | 'ai' | 'ecosystem' | 'settings'
type Id = string

type Project = { id: Id; name: string; color: string }
type Task = { id: Id; title: string; projectId: Id; done: boolean; priority: 'low' | 'medium' | 'high'; due?: string; minutes: number }
type EventItem = { id: Id; title: string; date: string; time: string; minutes: number; kind: 'focus' | 'deadline' | 'class' }
type Habit = { id: Id; name: string; cadence: 'daily' | 'weekly'; days: string[]; completions: string[] }
type Goal = { id: Id; title: string; target: number; current: number; unit: string; due: string }
type Note = { id: Id; title: string; body: string; tags: string[]; pinned: boolean; updatedAt: string }
type StudyCard = { id: Id; front: string; back: string; due: string; reviews: number }
type Session = { id: Id; startedAt: string; endedAt: string; duration: number; mode: Mode; completed: boolean }
type PersistedState = {
  tasks: Task[]; projects: Project[]; events: EventItem[]; habits: Habit[]; goals: Goal[]; notes: Note[]
  studyCards: StudyCard[]; sessions: Session[]; theme: Theme; accent: string; mode: Mode
  remaining: number; timerEndsAt?: number; isRunning: boolean; completedFocus: number
  ambient: 'rain' | 'forest' | 'cafe' | 'night'; volume: number; soundOn: boolean; xp: number
  showCompleted: boolean; aiProvider: string; aiModel: string; quietHours: boolean
  focusProfiles: FocusProfile[]; activeFocusProfileId: string; room: RoomState; enabledIntegrations: string[]
  account: LocalAccount | null
  timerDurations: TimerDurations
}

const durationFor = (state: PersistedState, mode: Mode) => mode === 'stopwatch' ? 0 : state.timerDurations[mode]
const ambientPresets = [
  { id: 'rain', label: 'Rainy window', color: '#4d79a5', icon: CloudRain },
  { id: 'forest', label: 'Deep forest', color: '#3e806d', icon: Sparkles },
  { id: 'cafe', label: 'Quiet café', color: '#ad735d', icon: Volume2 },
  { id: 'night', label: 'Night sky', color: '#3c3b85', icon: Moon },
] as const
const uid = () => crypto.randomUUID()
const today = () => localDateKey()
const formatTime = (seconds: number) => {
  const safe = Math.max(0, Math.floor(seconds))
  return `${Math.floor(safe / 60).toString().padStart(2, '0')}:${(safe % 60).toString().padStart(2, '0')}`
}
const defaultProjects: Project[] = [{ id: 'design', name: 'Design system', color: '#b57cff' }, { id: 'personal', name: 'Personal', color: '#6ed6c4' }]
const defaultTasks: Task[] = [
  { id: '1', title: 'Shape the next meaningful thing', projectId: 'design', done: false, priority: 'high', minutes: 45 },
  { id: '2', title: 'Clear the small wins from today', projectId: 'personal', done: false, priority: 'medium', due: today(), minutes: 25 },
  { id: '3', title: 'Write down one idea worth keeping', projectId: 'design', done: true, priority: 'low', minutes: 15 },
]
const getDefaultState = (): PersistedState => ({
  tasks: defaultTasks, projects: defaultProjects, events: [], habits: [{ id: 'h1', name: 'Morning pages', cadence: 'daily', days: [], completions: [] }],
  goals: [{ id: 'g1', title: 'Build a sustainable focus practice', target: 20, current: 7, unit: 'sessions', due: '2026-12-01' }],
  notes: [{ id: 'n1', title: 'Welcome to Pendulum', body: 'Use this space for ideas, meeting notes, and daily reflection.', tags: ['getting-started'], pinned: true, updatedAt: new Date().toISOString() }],
  studyCards: [{ id: 'c1', front: 'What makes a habit sustainable?', back: 'A clear cue, a small action, and a meaningful reward.', due: today(), reviews: 0 }],
  sessions: [], theme: 'dark', accent: '#a66bff', mode: 'focus', remaining: DEFAULT_TIMER_DURATIONS.focus, isRunning: false, completedFocus: 0,
  ambient: 'rain', volume: 35, soundOn: false, xp: 120, showCompleted: true, aiProvider: 'Not configured', aiModel: 'Local / optional', quietHours: false,
  focusProfiles: defaultFocusProfiles, activeFocusProfileId: 'deep-work', room: { active: false, participants: [] }, enabledIntegrations: integrationRegistry.filter((item) => item.status !== 'boundary').map((item) => item.id),
  account: null,
  timerDurations: DEFAULT_TIMER_DURATIONS,
})
const getInitialState = getDefaultState

function App() {
  const [state, setState] = useState<PersistedState>(getInitialState)
  const [renderDate] = useState(() => new Date())
  const [hydrated, setHydrated] = useState(false)
  const [storageBackend, setStorageBackend] = useState('memory')
  const [view, setView] = useState<View>('home')
  const [showLanding, setShowLanding] = useState(true)
  const [fullscreenMode, setFullscreenMode] = useState<FullscreenMode | null>(null)
  const [fullscreenFallback, setFullscreenFallback] = useState(false)
  const [query, setQuery] = useState('')
  const [draft, setDraft] = useState('')
  const [selectedNote, setSelectedNote] = useState<Id | null>(null)
  const [toast, setToast] = useState('')
  const importRef = useRef<HTMLInputElement>(null)
  const shellRef = useRef<HTMLDivElement>(null)
  const fullscreenExitRef = useRef<HTMLButtonElement>(null)
  const fullscreenTriggerRef = useRef<HTMLButtonElement>(null)
  const [audioEngine] = useState(() => new AmbientAudioEngine())
  const accountEditedDuringHydration = useRef<LocalAccount | null | undefined>(undefined)

  useEffect(() => {
    let active = true
    void readPersistedState(getDefaultState()).then((result) => {
      if (!active) return
      const timerEndsAt = result.value.timerEndsAt
      const recovered = timerEndsAt && result.value.isRunning && result.value.mode !== 'stopwatch'
        ? { ...result.value, remaining: Math.max(0, Math.ceil((timerEndsAt - Date.now()) / 1000)), isRunning: timerEndsAt > Date.now() }
        : result.value
      setState({
        ...getDefaultState(),
        ...recovered,
        timerDurations: normalizeTimerDurations(recovered.timerDurations),
        ...(accountEditedDuringHydration.current !== undefined ? { account: accountEditedDuringHydration.current } : {}),
      })
      setStorageBackend(result.backend)
      setHydrated(true)
    })
    return () => { active = false }
  }, [])
  useEffect(() => {
    if (hydrated) void writePersistedState(state).then(setStorageBackend)
  }, [hydrated, state])
  useEffect(() => {
    if (!state.isRunning) return
    const interval = window.setInterval(() => {
      setState((current) => {
        const now = Date.now()
        const remaining = current.mode === 'stopwatch' ? Math.max(0, Math.floor((now - (current.timerEndsAt ?? now)) / 1000)) : Math.ceil(((current.timerEndsAt ?? now) - now) / 1000)
        if (current.mode !== 'stopwatch' && remaining <= 0) {
          const duration = durationFor(current, current.mode)
          const startedAt = new Date((current.timerEndsAt ?? now) - duration * 1000).toISOString()
          const endedAt = new Date().toISOString()
          const finished: Session = { id: uid(), startedAt, endedAt, duration, mode: current.mode, completed: true }
          notify('Pendulum session complete', { body: current.mode === 'focus' ? 'Take a thoughtful break.' : 'Ready when you are.' })
          return { ...current, remaining: duration, timerEndsAt: undefined, isRunning: false, completedFocus: current.mode === 'focus' ? current.completedFocus + 1 : current.completedFocus, xp: current.xp + (current.mode === 'focus' ? 25 : 5), sessions: [...current.sessions, finished] }
        }
        return { ...current, remaining }
      })
    }, 500)
    return () => window.clearInterval(interval)
  }, [state.isRunning, state.mode])
  useEffect(() => {
    if (state.soundOn) audioEngine.start(state.ambient, state.volume)
    else audioEngine.stop()
    audioEngine.setVolume(state.volume)
  }, [audioEngine, state.ambient, state.soundOn, state.volume])
  useEffect(() => () => audioEngine.dispose(), [audioEngine])
  useEffect(() => {
    const handleFullscreenChange = () => {
      if (fullscreenMode && document.fullscreenElement !== shellRef.current) {
        setFullscreenMode(null)
        setFullscreenFallback(false)
      }
    }
    document.addEventListener('fullscreenchange', handleFullscreenChange)
    return () => document.removeEventListener('fullscreenchange', handleFullscreenChange)
  }, [fullscreenMode])
  useEffect(() => {
    if (!fullscreenMode) return
    fullscreenExitRef.current?.focus()
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setFullscreenMode(null)
        setFullscreenFallback(false)
        if (document.fullscreenElement) void document.exitFullscreen().catch(() => setToast('Press Escape to leave browser full screen'))
      }
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [fullscreenMode])
  useEffect(() => {
    if (!fullscreenMode) return
    const previousOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => { document.body.style.overflow = previousOverflow }
  }, [fullscreenMode])
  useEffect(() => {
    if (!fullscreenMode) fullscreenTriggerRef.current?.focus()
  }, [fullscreenMode])
  useEffect(() => { if (!toast) return; const timeout = window.setTimeout(() => setToast(''), 2600); return () => window.clearTimeout(timeout) }, [toast])

  const activeTasks = state.tasks.filter((task) => !task.done)
  const completedTasks = state.tasks.filter((task) => task.done)
  const activeDuration = durationFor(state, state.mode)
  const progress = state.mode === 'stopwatch' ? 0 : Math.round(((activeDuration - state.remaining) / activeDuration) * 100)
  const focusMinutes = Math.round(state.sessions.reduce((sum, session) => sum + session.duration, 0) / 60)
  const currentNote = state.notes.find((note) => note.id === selectedNote) ?? state.notes[0]

  const update = (patch: Partial<PersistedState>) => {
    if (!hydrated && Object.hasOwn(patch, 'account')) accountEditedDuringHydration.current = patch.account ?? null
    setState((current) => ({ ...current, ...patch }))
  }
  const addToast = (message: string) => setToast(message)
  const startTimer = () => {
    const seconds = state.mode === 'stopwatch' ? 0 : state.remaining || durationFor(state, state.mode)
    const timerEndsAt = state.mode === 'stopwatch' ? Date.now() - state.remaining * 1000 : Date.now() + seconds * 1000
    update({ isRunning: true, timerEndsAt })
  }
  const pauseTimer = () => {
    const remaining = state.mode === 'stopwatch' ? state.remaining : Math.max(0, Math.ceil(((state.timerEndsAt ?? Date.now()) - Date.now()) / 1000))
    update({ isRunning: false, timerEndsAt: undefined, remaining })
  }
  const resetTimer = () => update({ isRunning: false, timerEndsAt: undefined, remaining: durationFor(state, state.mode) })
  const setMode = (mode: Mode) => update({ mode, isRunning: false, timerEndsAt: undefined, remaining: durationFor(state, mode) })
  const setTimerDuration = (mode: Mode, minutes: number) => {
    if (mode === 'stopwatch') return
    const seconds = durationMinutesToSeconds(minutes)
    if (seconds === undefined || state.isRunning) return
    update({
      timerDurations: { ...state.timerDurations, [mode]: seconds },
      ...(state.mode === mode ? { remaining: seconds, timerEndsAt: undefined } : {}),
    })
  }
  const openFullscreen = (mode: FullscreenMode) => {
    setFullscreenMode(mode)
    setFullscreenFallback(false)
    const shell = shellRef.current
    if (!shell?.requestFullscreen) {
      setFullscreenFallback(true)
      return
    }
    try {
      void shell.requestFullscreen().catch(() => setFullscreenFallback(true))
    } catch {
      setFullscreenFallback(true)
    }
  }
  const closeFullscreen = () => {
    setFullscreenMode(null)
    setFullscreenFallback(false)
    if (document.fullscreenElement) {
      void document.exitFullscreen().catch(() => addToast('Press Escape to leave browser full screen'))
    }
  }
  const addTask = (title = draft) => {
    if (!title.trim()) return
    update({ tasks: [...state.tasks, { id: uid(), title: title.trim(), projectId: state.projects[0]?.id ?? 'personal', done: false, priority: 'medium', minutes: 25 }] })
    setDraft('')
  }
  const toggleTask = (id: Id) => update({ tasks: state.tasks.map((task) => task.id === id ? { ...task, done: !task.done } : task) })
  const removeTask = (id: Id) => update({ tasks: state.tasks.filter((task) => task.id !== id) })
  const addEvent = () => {
    if (!draft.trim()) return
    update({ events: [...state.events, { id: uid(), title: draft.trim(), date: today(), time: '09:00', minutes: 45, kind: 'focus' }] })
    setDraft('')
  }
  const addHabit = () => {
    if (!draft.trim()) return
    update({ habits: [...state.habits, { id: uid(), name: draft.trim(), cadence: 'daily', days: [], completions: [] }] })
    setDraft('')
  }
  const completeHabit = (id: Id) => update({ habits: state.habits.map((habit) => habit.id === id && !habit.completions.includes(today()) ? { ...habit, completions: [...habit.completions, today()] } : habit) })
  const addGoal = () => {
    if (!draft.trim()) return
    update({ goals: [...state.goals, { id: uid(), title: draft.trim(), target: 10, current: 0, unit: 'steps', due: '2026-12-31' }] })
    setDraft('')
  }
  const addNote = () => {
    const note: Note = { id: uid(), title: draft.trim() || 'Untitled note', body: '', tags: [], pinned: false, updatedAt: new Date().toISOString() }
    update({ notes: [note, ...state.notes] }); setSelectedNote(note.id); setDraft('')
  }
  const updateNote = (patch: Partial<Note>) => currentNote && update({ notes: state.notes.map((note) => note.id === currentNote.id ? { ...note, ...patch, updatedAt: new Date().toISOString() } : note) })
  const exportData = () => {
    const blob = new Blob([JSON.stringify(state, null, 2)], { type: 'application/json' })
    const url = URL.createObjectURL(blob); const anchor = document.createElement('a'); anchor.href = url; anchor.download = 'pendulum-backup.json'; anchor.click(); URL.revokeObjectURL(url); addToast('Backup exported')
  }
  const importData = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0]; if (!file) return
    const reader = new FileReader(); reader.onload = () => { try {
      const imported: unknown = JSON.parse(String(reader.result))
      if (!imported || typeof imported !== 'object' || Array.isArray(imported)) throw new Error('Invalid backup')
      const backup = imported as Partial<PersistedState>
      update({ ...backup, timerDurations: normalizeTimerDurations(backup.timerDurations) })
      addToast('Backup restored')
    } catch { addToast('That backup file could not be read') } }; reader.readAsText(file)
  }

  if (showLanding) return <Landing state={state} progress={progress} formatTime={formatTime} enter={() => setShowLanding(false)} />

  const nav: { id: View; label: string; icon: typeof LayoutDashboard }[] = [
    { id: 'home', label: 'Overview', icon: LayoutDashboard }, { id: 'tasks', label: 'Tasks', icon: ListTodo },
    { id: 'planner', label: 'Planner', icon: Target }, { id: 'calendar', label: 'Calendar', icon: CalendarDays },
    { id: 'goals', label: 'Goals', icon: Goal }, { id: 'habits', label: 'Habits', icon: Flame },
    { id: 'analytics', label: 'Analytics', icon: BarChart3 }, { id: 'study', label: 'Study', icon: BookOpen },
    { id: 'notes', label: 'Notes', icon: Archive }, { id: 'ambient', label: 'Ambient', icon: CloudRain },
    { id: 'ai', label: 'AI assistant', icon: Sparkles }, { id: 'ecosystem', label: 'Ecosystem', icon: Users }, { id: 'settings', label: 'Settings', icon: Settings2 },
  ]

  return (
    <div ref={shellRef} className={`app-shell ${state.theme}`} style={{ '--accent': state.accent } as React.CSSProperties}>
      <aside className="sidebar" aria-label="Workspace navigation">
        <div className="brand"><span className="brand-mark">◒</span> pendulum</div>
        <div className="sidebar-label">Workspace</div>
        <div className="nav-scroll">{nav.map(({ id, label, icon: Icon }) => <button key={id} className={`side-link ${view === id ? 'active' : ''}`} onClick={() => setView(id)} aria-current={view === id ? 'page' : undefined}><Icon size={16} aria-hidden="true" /> {label}{id === 'tasks' && <span aria-label={`${activeTasks.length} open tasks`}>{activeTasks.length}</span>}</button>)}</div>
        <div className="sidebar-spacer" />
        <button className="side-link" onClick={() => update({ theme: state.theme === 'dark' ? 'light' : 'dark' })}>{state.theme === 'dark' ? <Sun size={16} /> : <Moon size={16} />} {state.theme === 'dark' ? 'Light mode' : 'Dark mode'}</button>
        <button className="profile" onClick={() => setView('settings')} aria-label="Open local profile"><span>{state.account?.initials ?? 'PC'}</span><div><strong>{state.account?.displayName ?? 'Personal space'}</strong><small>{state.account ? 'Local profile' : 'Create local profile'} · {state.xp} XP</small></div></button>
      </aside>
      <main className="workspace" id="main-content">
        <header className="workspace-header"><div><span className="crumb">{formatLocalDate(renderDate, { weekday: 'long', month: 'long', day: 'numeric' })}</span><h2>{headings[view]}</h2></div><div className="header-actions"><div className="global-search"><Search size={14} aria-hidden="true" /><input aria-label="Search your workspace" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search your workspace" /></div><button className="icon-button" onClick={() => setShowLanding(true)} aria-label="Back to landing"><X size={18} aria-hidden="true" /></button></div></header>
        {view === 'home' && <Overview state={state} activeTasks={activeTasks} focusMinutes={focusMinutes} progress={progress} formatTime={formatTime} setView={setView} startTimer={startTimer} pauseTimer={pauseTimer} resetTimer={resetTimer} setMode={setMode} setTimerDuration={setTimerDuration} openFullscreen={openFullscreen} fullscreenTriggerRef={fullscreenTriggerRef} addTask={addTask} draft={draft} setDraft={setDraft} toggleTask={toggleTask} removeTask={removeTask} />}
        {view === 'tasks' && <Tasks state={state} draft={draft} setDraft={setDraft} addTask={addTask} toggleTask={toggleTask} removeTask={removeTask} query={query} />}
        {view === 'planner' && <Planner state={state} draft={draft} setDraft={setDraft} addTask={addTask} addEvent={addEvent} />}
        {view === 'calendar' && <Calendar state={state} startDate={renderDate} />}
        {view === 'goals' && <Goals state={state} draft={draft} setDraft={setDraft} addGoal={addGoal} update={update} />}
        {view === 'habits' && <Habits state={state} draft={draft} setDraft={setDraft} addHabit={addHabit} completeHabit={completeHabit} />}
        {view === 'analytics' && <Analytics state={state} focusMinutes={focusMinutes} completedTasks={completedTasks.length} />}
        {view === 'study' && <Study state={state} update={update} />}
        {view === 'notes' && <Notes state={state} currentNote={currentNote} selectedNote={selectedNote} setSelectedNote={setSelectedNote} addNote={addNote} updateNote={updateNote} query={query} />}
        {view === 'ambient' && <Ambient state={state} update={update} now={renderDate} />}
        {view === 'ai' && <Assistant state={state} addTask={addTask} update={update} />}
        {view === 'ecosystem' && <Ecosystem state={state} update={update} />}
        {view === 'settings' && <Settings state={state} update={update} exportData={exportData} importData={() => importRef.current?.click()} storageBackend={storageBackend} resetData={() => { void clearPersistedState().then(() => { setState(getDefaultState()); setStorageBackend('memory'); addToast('Local data reset') }) }} />}
        <input ref={importRef} className="hidden-input" type="file" accept="application/json" onChange={importData} />
        {toast && <div className="toast"><Check size={15} />{toast}</div>}
      </main>
      {fullscreenMode && <FullscreenTimer
        mode={fullscreenMode}
        fallback={fullscreenFallback}
        state={state}
        formatTime={formatTime}
        setMode={setMode}
        setFullscreenMode={setFullscreenMode}
        update={update}
        startTimer={startTimer}
        pauseTimer={pauseTimer}
        resetTimer={resetTimer}
        setTimerDuration={setTimerDuration}
        closeFullscreen={closeFullscreen}
        exitRef={fullscreenExitRef}
      />}
    </div>
  )
}

const headings: Record<View, string> = { home: 'A clear place to begin.', tasks: 'Your open loops.', planner: 'Shape the day before it shapes you.', calendar: 'See the shape of your time.', goals: 'Small steps, visible direction.', habits: 'Practice what matters.', analytics: 'Notice your rhythm.', study: 'Learn with intention.', notes: 'A place for your thinking.', ambient: 'Make the room work for you.', ai: 'A quiet co-pilot, on your terms.', ecosystem: 'Connect without giving up your independence.', settings: 'Make Pendulum yours.' }

function Landing({ state, progress, formatTime, enter }: { state: PersistedState; progress: number; formatTime: (n: number) => string; enter: () => void }) {
  return <main className="landing"><div className="orb orb-one" /><div className="orb orb-two" /><nav className="landing-nav"><div className="brand"><span className="brand-mark">◒</span> pendulum</div><div className="nav-links"><a href="#philosophy">Why Pendulum</a><a href="#features">Features</a><button className="ghost-button" onClick={enter}>Open workspace <ChevronRight size={16} /></button></div></nav><section className="hero"><div className="hero-copy"><motion.div initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} className="eyebrow"><Sparkles size={14} /> A calmer way to get things done</motion.div><motion.h1 initial={{ opacity: 0, y: 28 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: .08 }}>Make time<br /><em>meaningful.</em></motion.h1><motion.p initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: .18 }}>Focus, planning, learning, and reflection in one beautifully quiet workspace. Free forever, local-first, and made for your best hours.</motion.p><div className="hero-actions"><button className="primary-button" onClick={enter}>Enter your workspace <ChevronRight size={17} /></button><span className="microcopy">No account required · Your data stays yours</span></div></div><motion.div className="hero-card-wrap" initial={{ opacity: 0, scale: .92, rotate: 2 }} animate={{ opacity: 1, scale: 1, rotate: 0 }} transition={{ delay: .2, duration: .8 }}><div className="hero-card-glow" /><div className="hero-card"><div className="mini-top"><span>Today · local workspace</span><span className="live-dot">● Ready</span></div><div className="mini-time">{formatTime(state.remaining)}</div><div className="mini-task"><span className="mini-check"><Check size={12} /></span><span>Make space for the important</span><span>↗</span></div><div className="mini-progress"><span style={{ width: `${Math.max(progress, 8)}%` }} /></div><div className="mini-bottom"><span>Focus session</span><button onClick={enter}><Play size={13} fill="currentColor" /> Start</button></div></div></motion.div></section><section className="signal-row" id="philosophy"><span>FOCUS</span><span>PLAN</span><span>ORGANISE</span><span>LEARN</span><span>IMPROVE</span></section><section className="feature-strip" id="features"><div><Clock3 size={20} /><strong>One gentle rhythm</strong><p>A reliable timer, planning surface, and reflection loop.</p></div><div><BookOpen size={20} /><strong>More than a timer</strong><p>Habits, notes, goals, study cards, and real progress signals.</p></div><div><Zap size={20} /><strong>Private by default</strong><p>Your workspace starts offline and stays yours until you choose otherwise.</p></div></section><footer className="landing-footer"><span>pendulum / all in one timer</span><span>Built for attention, not addiction.</span></footer></main>
}

function Overview({ state, activeTasks, focusMinutes, progress, formatTime, setView, startTimer, pauseTimer, resetTimer, setMode, setTimerDuration, openFullscreen, fullscreenTriggerRef, addTask, draft, setDraft, toggleTask, removeTask }: {
  state: PersistedState; activeTasks: Task[]; focusMinutes: number; progress: number; formatTime: (n: number) => string
  setView: (view: View) => void; startTimer: () => void; pauseTimer: () => void; resetTimer: () => void
  setMode: (mode: Mode) => void; setTimerDuration: (mode: TimedMode, minutes: number) => void
  openFullscreen: (mode: FullscreenMode) => void; fullscreenTriggerRef: React.RefObject<HTMLButtonElement | null>
  addTask: () => void; draft: string; setDraft: (value: string) => void; toggleTask: (id: Id) => void; removeTask: (id: Id) => void
}) {
  const timedMode: TimedMode | undefined = state.mode === 'stopwatch' ? undefined : state.mode
  return <section className="overview-grid">
    <div className="timer-panel panel">
      <div className="panel-heading"><div><span className="overline">Current intention</span><h3>{state.mode === 'focus' ? 'Deep work' : state.mode}</h3></div><span className="session-state">{state.isRunning ? 'In progress' : 'Ready when you are'}</span></div>
      <div className="timer-orbit" aria-live="polite" aria-label={`${formatTime(state.remaining)} remaining`}><div className="orbit-ring" style={{ '--progress': `${progress * 3.6}deg` } as React.CSSProperties}><div className="timer-inner"><span>{state.mode === 'focus' ? 'Focus' : state.mode}</span><strong>{formatTime(state.remaining)}</strong><small>{progress > 0 ? `${progress}% complete` : 'A fresh start'}</small></div></div></div>
      <div className="mode-tabs">{(['focus', 'short', 'long', 'stopwatch', 'countdown'] as Mode[]).map((mode) => <button key={mode} className={state.mode === mode ? 'selected' : ''} onClick={() => setMode(mode)} aria-pressed={state.mode === mode}>{mode === 'stopwatch' ? 'Stopwatch' : mode === 'countdown' ? 'Countdown' : mode === 'focus' ? 'Focus' : mode === 'short' ? 'Short break' : 'Long break'}</button>)}</div>
      {timedMode && <TimerDurationEditor mode={timedMode} seconds={state.timerDurations[timedMode]} disabled={state.isRunning} onChange={(minutes) => setTimerDuration(timedMode, minutes)} />}
      <TimerControls state={state} startTimer={startTimer} pauseTimer={pauseTimer} resetTimer={resetTimer} />
      <button ref={fullscreenTriggerRef} className="fullscreen-launch" onClick={() => openFullscreen('ambient')}><Maximize2 size={15} aria-hidden="true" /> Open fullscreen timer</button>
    </div>
    <div className="today-panel panel"><div className="panel-heading"><div><span className="overline">Today</span><h3>{activeTasks.length} things in motion</h3></div><button className="text-button" onClick={() => setView('tasks')}>View all <ChevronRight size={14} /></button></div><div className="task-list">{state.tasks.slice(0, 5).map((task) => <TaskItem key={task.id} task={task} project={state.projects.find((project) => project.id === task.projectId)} onToggle={toggleTask} onRemove={removeTask} />)}</div><QuickAdd draft={draft} setDraft={setDraft} add={addTask} placeholder="Add a task to your day..." /></div>
    <div className="quote-panel panel"><span className="quote-mark">“</span><p>The quality of your attention is the quality of your life.</p><span className="quote-author">— Seneca</span></div>
    <div className="pulse-panel panel"><div className="panel-heading"><div><span className="overline">Your pulse</span><h3>{focusMinutes} minutes measured</h3></div><span className="pulse-value">{state.xp} <small>XP</small></span></div><div className="bars">{[38, 58, 42, 76, 62, 88, 54].map((height, index) => <i key={index} style={{ height: `${height}%`, opacity: index === 6 ? 1 : .45 }} />)}</div><div className="bar-labels"><span>Mon</span><span>Tue</span><span>Wed</span><span>Thu</span><span>Fri</span><span>Sat</span><span>Today</span></div></div>
  </section>
}

function TimerDurationEditor({ mode, seconds, disabled, onChange }: { mode: TimedMode; seconds: number; disabled: boolean; onChange: (minutes: number) => void }) {
  const label = mode === 'short' ? 'Short break' : mode === 'long' ? 'Long break' : mode === 'countdown' ? 'Countdown' : 'Focus'
  return <label className="timer-duration-editor">
    <span>{label} duration</span>
    <input aria-label={`${label} duration in minutes`} type="number" min="1" max="180" step="1" value={seconds / 60} disabled={disabled} onChange={(event) => {
      if (event.target.value === '') return
      const minutes = Number(event.target.value)
      if (durationMinutesToSeconds(minutes) !== undefined) onChange(minutes)
    }} />
    <span>minutes</span>
  </label>
}

function TimerControls({ state, startTimer, pauseTimer, resetTimer }: { state: PersistedState; startTimer: () => void; pauseTimer: () => void; resetTimer: () => void }) {
  return <div className="timer-controls"><button className="primary-button timer-button" onClick={state.isRunning ? pauseTimer : startTimer} aria-label={state.isRunning ? 'Pause timer' : 'Begin session'}>{state.isRunning ? <Pause size={17} fill="currentColor" aria-hidden="true" /> : <Play size={17} fill="currentColor" aria-hidden="true" />}{state.isRunning ? 'Pause' : 'Begin session'}</button><button className="icon-button" onClick={resetTimer} aria-label="Reset timer"><RotateCcw size={17} aria-hidden="true" /></button></div>
}

function FullscreenTimer({ mode, fallback, state, formatTime, setMode, setFullscreenMode, update, startTimer, pauseTimer, resetTimer, setTimerDuration, closeFullscreen, exitRef }: {
  mode: FullscreenMode
  fallback: boolean
  state: PersistedState
  formatTime: (seconds: number) => string
  setMode: (mode: Mode) => void
  setFullscreenMode: (mode: FullscreenMode) => void
  update: (patch: Partial<PersistedState>) => void
  startTimer: () => void
  pauseTimer: () => void
  resetTimer: () => void
  setTimerDuration: (mode: TimedMode, minutes: number) => void
  closeFullscreen: () => void
  exitRef: React.RefObject<HTMLButtonElement | null>
}) {
  const [now, setNow] = useState(() => new Date())
  const timedMode: TimedMode | undefined = state.mode === 'stopwatch' ? undefined : state.mode
  const activeDuration = durationFor(state, state.mode)
  const progress = state.mode === 'stopwatch' ? 0 : Math.round(((activeDuration - state.remaining) / activeDuration) * 100)

  useEffect(() => {
    const interval = window.setInterval(() => setNow(new Date()), 1000)
    return () => window.clearInterval(interval)
  }, [])

  const handleKeyDown = (event: React.KeyboardEvent<HTMLElement>) => {
    if (event.key !== 'Tab') return
    const controls = event.currentTarget.querySelectorAll<HTMLElement>('button:not(:disabled), input:not(:disabled)')
    const first = controls[0]
    const last = controls[controls.length - 1]
    if (event.shiftKey && document.activeElement === first) {
      event.preventDefault()
      last?.focus()
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault()
      first?.focus()
    }
  }

  const timerLabel = state.mode === 'stopwatch' ? `${state.remaining} seconds elapsed` : `${formatTime(state.remaining)} remaining`
  const displayModes: { id: FullscreenMode; label: string }[] = [
    { id: 'flip', label: 'Flip clock' },
    { id: 'ambient', label: 'Ambient scene' },
    { id: 'focus', label: 'Focus mode' },
  ]

  return <section
    className={`fullscreen-timer scene-${state.ambient} fullscreen-${mode}`}
    role="dialog"
    aria-modal="true"
    aria-label="Fullscreen timer"
    onKeyDown={handleKeyDown}
  >
    <header className="fullscreen-header">
      <div className="brand"><span className="brand-mark" aria-hidden="true">◒</span> pendulum</div>
      <div className="fullscreen-display-tabs" role="group" aria-label="Fullscreen display mode">
        {displayModes.map((item) => <button key={item.id} onClick={() => setFullscreenMode(item.id)} aria-pressed={mode === item.id}>{item.label}</button>)}
      </div>
      {fallback && <span className="fullscreen-fallback" role="status">Windowed mode · press Escape to exit</span>}
      <button ref={exitRef} className="fullscreen-exit" onClick={closeFullscreen} aria-label="Exit fullscreen timer (Escape)"><X size={18} aria-hidden="true" /><span>Exit</span></button>
    </header>

    <main className={`fullscreen-main ${mode}`}>
      {mode === 'flip' && <div className="flip-clock-face">
        <span className="fullscreen-overline">{state.mode === 'focus' ? 'A moment for deep work' : state.mode}</span>
        <time className="flip-clock" role="timer" aria-label={timerLabel}>
          <span className="flip-unit"><strong>{formatTime(state.remaining).split(':')[0]}</strong><small>minutes</small></span>
          <span className="flip-separator" aria-hidden="true">:</span>
          <span className="flip-unit"><strong>{formatTime(state.remaining).split(':')[1]}</strong><small>seconds</small></span>
        </time>
        <p>{state.isRunning ? 'Stay with the moment.' : 'Ready when you are.'}</p>
      </div>}
      {mode === 'focus' && <div className="focus-face">
        <span className="fullscreen-overline">{state.mode === 'focus' ? 'Current intention' : state.mode}</span>
        <h1>{state.mode === 'focus' ? 'Deep work' : state.mode === 'stopwatch' ? 'Open-ended focus' : 'A thoughtful pause'}</h1>
        <time className="focus-time" role="timer" aria-label={timerLabel}>{formatTime(state.remaining)}</time>
        <p>{state.isRunning ? 'One thing at a time.' : 'Let the next thing be enough.'}</p>
      </div>}
      {mode === 'ambient' && <div className="ambient-face">
        <span className="fullscreen-overline">A little space to focus</span>
        <h1>{ambientPresets.find((preset) => preset.id === state.ambient)?.label}</h1>
        <time className="ambient-local-clock" aria-label="Local time">{formatLocalTime(now, { hour: '2-digit', minute: '2-digit' })}</time>
      </div>}
    </main>

    {mode === 'ambient' && <aside className="fullscreen-timer-card" aria-label="Current timer">
      <span className="fullscreen-overline">{state.isRunning ? 'Session in progress' : 'Ready when you are'}</span>
      <strong>{state.mode === 'focus' ? 'Deep work' : state.mode === 'stopwatch' ? 'Open-ended focus' : state.mode}</strong>
      <time role="timer" aria-label={timerLabel}>{formatTime(state.remaining)}</time>
      <div className="fullscreen-progress" aria-label={`${progress}% complete`}><span style={{ width: `${progress}%` }} /></div>
    </aside>}

    <footer className="fullscreen-footer">
      {mode === 'ambient' && <div className="fullscreen-ambient-controls">
        <div className="fullscreen-presets" role="group" aria-label="Ambient scene">
          {ambientPresets.map(({ id, label, icon: Icon }) => <button key={id} onClick={() => update({ ambient: id })} aria-label={`Use ${label} scene`} aria-pressed={state.ambient === id}><Icon size={16} aria-hidden="true" /><span>{label}</span></button>)}
        </div>
        <button className={`fullscreen-sound ${state.soundOn ? 'selected' : ''}`} onClick={() => update({ soundOn: !state.soundOn })} aria-pressed={state.soundOn} aria-label={state.soundOn ? 'Turn ambient sound off' : 'Turn ambient sound on'}><Volume2 size={16} aria-hidden="true" /><span>{state.soundOn ? 'Sound on' : 'Sound off'}</span></button>
        <label className="sr-only" htmlFor="fullscreen-volume">Ambient volume</label>
        <input id="fullscreen-volume" className="fullscreen-volume" type="range" min="0" max="100" value={state.volume} onChange={(event) => update({ volume: Number(event.target.value) })} />
      </div>}
      <div className="fullscreen-timer-controls">
        <div className="fullscreen-session-tabs" role="group" aria-label="Timer mode">
          {(['focus', 'short', 'long', 'stopwatch', 'countdown'] as Mode[]).map((timerMode) => <button key={timerMode} onClick={() => setMode(timerMode)} aria-pressed={state.mode === timerMode}>{timerMode === 'short' ? 'Short break' : timerMode === 'long' ? 'Long break' : timerMode === 'stopwatch' ? 'Stopwatch' : timerMode === 'countdown' ? 'Countdown' : 'Focus'}</button>)}
        </div>
        {timedMode && <TimerDurationEditor mode={timedMode} seconds={state.timerDurations[timedMode]} disabled={state.isRunning} onChange={(minutes) => setTimerDuration(timedMode, minutes)} />}
        <TimerControls state={state} startTimer={startTimer} pauseTimer={pauseTimer} resetTimer={resetTimer} />
      </div>
    </footer>
  </section>
}
function QuickAdd({ draft, setDraft, add, placeholder }: { draft: string; setDraft: (value: string) => void; add: () => void; placeholder: string }) { return <div className="quick-add"><input aria-label={placeholder} value={draft} onChange={(event) => setDraft(event.target.value)} onKeyDown={(event) => event.key === 'Enter' && add()} placeholder={placeholder} /><button onClick={add} aria-label={`Add ${placeholder.toLowerCase()}`}><Plus size={17} aria-hidden="true" /></button></div> }
function TaskItem({ task, project, onToggle, onRemove }: { task: Task; project?: Project; onToggle: (id: Id) => void; onRemove: (id: Id) => void }) { return <div className={`task-item ${task.done ? 'done' : ''}`}><button className="task-check" onClick={() => onToggle(task.id)} aria-label={task.done ? 'Mark task incomplete' : 'Complete task'}>{task.done ? <Check size={14} /> : <Circle size={14} />}</button><span className="task-title">{task.title}</span><span className={`priority ${task.priority}`}>{task.priority}</span><span className="task-project"><i style={{ background: project?.color }} />{project?.name}</span><button className="remove-task" onClick={() => onRemove(task.id)} aria-label="Delete task"><Trash2 size={14} /></button></div> }

function Tasks({ state, draft, setDraft, addTask, toggleTask, removeTask, query }: { state: PersistedState; draft: string; setDraft: (value: string) => void; addTask: () => void; toggleTask: (id: Id) => void; removeTask: (id: Id) => void; query: string }) {
  const [layout, setLayout] = useState<'list' | 'kanban' | 'timeline'>('list')
  const tasks = state.tasks.filter((task) => task.title.toLowerCase().includes(query.toLowerCase()))
  const columns = [
    { title: 'To do', items: tasks.filter((task) => !task.done) },
    { title: 'Done', items: tasks.filter((task) => task.done) },
  ]
  return <section className="tasks-view panel"><div className="panel-heading"><div><span className="overline">Task studio</span><h3>Everything you want to move forward</h3></div><span className="session-state">{state.tasks.filter((task) => task.done).length} complete</span></div><div className="filter-row"><button className={layout === 'list' ? 'selected' : ''} onClick={() => setLayout('list')}>List view</button><button className={layout === 'kanban' ? 'selected' : ''} onClick={() => setLayout('kanban')}>Kanban board</button><button className={layout === 'timeline' ? 'selected' : ''} onClick={() => setLayout('timeline')}>Timeline</button></div>{layout === 'list' && <div className="task-list large-list">{tasks.map((task) => <TaskItem key={task.id} task={task} project={state.projects.find((project) => project.id === task.projectId)} onToggle={toggleTask} onRemove={removeTask} />)}</div>}{layout === 'kanban' && <div className="kanban-grid">{columns.map((column) => <div className="kanban-column" key={column.title}><span className="overline">{column.title}</span>{column.items.map((task) => <div className="kanban-card" key={task.id}><strong>{task.title}</strong><small>{task.priority} · {task.minutes} min</small><button onClick={() => toggleTask(task.id)}>{task.done ? 'Reopen' : 'Complete'}</button></div>)}</div>)}</div>}{layout === 'timeline' && <div className="timeline-board">{scheduleTasks(tasks.map((task) => ({ id: task.id, title: task.title, priority: task.priority, minutes: task.minutes, due: task.due, done: task.done }))).map((block) => <div className="timeline-block" key={block.taskId}><span>{block.start}</span><div><strong>{block.title}</strong><small>{block.end} · {block.minutes} min</small></div></div>)}</div>}<QuickAdd draft={draft} setDraft={setDraft} add={addTask} placeholder="Add another task..." /></section>
}
function Planner({ state, draft, setDraft, addTask, addEvent }: { state: PersistedState; draft: string; setDraft: (value: string) => void; addTask: () => void; addEvent: () => void }) { return <section className="module-grid"><div className="panel module-card wide"><div className="panel-heading"><div><span className="overline">Morning plan</span><h3>Give today a shape</h3></div><span className="session-state">{state.tasks.filter((task) => task.due === today()).length} due today</span></div><p className="muted-copy">Choose one important outcome, then make room for the rest.</p><label className="field-label">Today's priority</label><QuickAdd draft={draft} setDraft={setDraft} add={addTask} placeholder="What would make today meaningful?" /></div><div className="panel module-card"><span className="overline">Time blocks</span><h3>Protect the good hours</h3><div className="timeline">{['09:00 Deep work', '11:00 Admin & messages', '14:00 Learning block', '16:00 Review & reset'].map((item) => <div key={item}><i />{item}</div>)}</div></div><div className="panel module-card"><span className="overline">Quick schedule</span><h3>Put a block on the calendar</h3><QuickAdd draft={draft} setDraft={setDraft} add={addEvent} placeholder="e.g. Research session" /></div></section> }
function Calendar({ state, startDate }: { state: PersistedState; startDate: Date }) { const days = Array.from({ length: 14 }, (_, index) => { const date = new Date(startDate); date.setDate(date.getDate() + index); return date }); return <section className="calendar-view panel"><div className="panel-heading"><div><span className="overline">Two-week view</span><h3>Your time, at a glance</h3></div><CalendarDays size={20} aria-hidden="true" /></div><div className="calendar-grid">{days.map((date) => { const key = localDateKey(date); const items = state.events.filter((event) => event.date === key); return <div className={`calendar-day ${key === localDateKey(startDate) ? 'today' : ''}`} key={key}><strong>{formatLocalDate(date, { weekday: 'short' })}</strong><span>{date.getDate()}</span>{items.map((item) => <em key={item.id}>{item.title}</em>)}</div> })}</div></section> }
function Goals({ state, draft, setDraft, addGoal, update }: { state: PersistedState; draft: string; setDraft: (value: string) => void; addGoal: () => void; update: (patch: Partial<PersistedState>) => void }) { return <section className="module-grid">{state.goals.map((goal) => <div className="goal-card panel" key={goal.id}><div className="goal-icon"><Goal size={19} /></div><span className="overline">{goal.due}</span><h3>{goal.title}</h3><div className="goal-progress"><span style={{ width: `${Math.min(100, goal.current / goal.target * 100)}%` }} /></div><div className="goal-meta"><span>{goal.current} / {goal.target} {goal.unit}</span><button onClick={() => update({ goals: state.goals.map((item) => item.id === goal.id ? { ...item, current: Math.min(item.target, item.current + 1) } : item) })}>Log progress <Plus size={13} /></button></div></div>)}<div className="panel module-card add-card"><span className="overline">New direction</span><h3>What are you moving toward?</h3><QuickAdd draft={draft} setDraft={setDraft} add={addGoal} placeholder="Name a goal..." /></div></section> }
function Habits({ state, draft, setDraft, addHabit, completeHabit }: { state: PersistedState; draft: string; setDraft: (value: string) => void; addHabit: () => void; completeHabit: (id: Id) => void }) { return <section className="module-grid">{state.habits.map((habit) => <div className="habit-card panel" key={habit.id}><div className="habit-top"><div className="habit-icon"><Flame size={18} /></div><span>{habit.cadence}</span></div><h3>{habit.name}</h3><div className="habit-days">{Array.from({ length: 7 }, (_, index) => <i className={index === 6 && habit.completions.includes(today()) ? 'done' : ''} key={index} />)}</div><button className={`habit-action ${habit.completions.includes(today()) ? 'done' : ''}`} onClick={() => completeHabit(habit.id)}>{habit.completions.includes(today()) ? <><Check size={14} /> Done today</> : 'Mark today complete'}</button></div>)}<div className="panel module-card add-card"><span className="overline">Build gently</span><h3>Add a practice</h3><QuickAdd draft={draft} setDraft={setDraft} add={addHabit} placeholder="e.g. Walk outside..." /></div></section> }
function Analytics({ state, focusMinutes, completedTasks }: { state: PersistedState; focusMinutes: number; completedTasks: number }) { const average = state.sessions.length ? Math.round(focusMinutes / state.sessions.length) : 0; return <section className="analytics-grid"><div className="metric-card panel"><span>Focus time</span><strong>{focusMinutes}<small> min</small></strong><em>Measured from completed sessions</em></div><div className="metric-card panel"><span>Sessions</span><strong>{state.sessions.length}</strong><em>{average} min average</em></div><div className="metric-card panel"><span>Tasks complete</span><strong>{completedTasks}</strong><em>Across your local workspace</em></div><div className="panel chart-card"><div className="panel-heading"><div><span className="overline">Focus distribution</span><h3>Return, don't grind</h3></div><BarChart3 size={20} /></div><div className="bars tall">{[38, 58, 42, 76, 62, 88, 54].map((height, index) => <i key={index} style={{ height: `${height}%` }} />)}</div><div className="bar-labels"><span>Mon</span><span>Tue</span><span>Wed</span><span>Thu</span><span>Fri</span><span>Sat</span><span>Today</span></div></div><div className="panel chart-card"><span className="overline">Measured history</span><h3>Recent sessions</h3><div className="session-history">{state.sessions.slice(-5).reverse().map((session) => <div key={session.id}><span>{formatLocalDate(new Date(session.endedAt))}</span><strong>{session.mode}</strong><em>{Math.round(session.duration / 60)} min</em></div>)}</div></div></section> }
function Study({ state, update }: { state: PersistedState; update: (patch: Partial<PersistedState>) => void }) { const card = state.studyCards[0]; return <section className="study-grid"><div className="study-hero panel"><span className="overline">Spaced repetition</span><h3>Remember what you learn.</h3><p className="muted-copy">{state.studyCards.length} cards in your deck · {state.studyCards.filter((item) => item.reviews > 0).length} reviewed</p>{card && <div className="flashcard"><span>{card.front}</span><small>Reveal the answer in your head, then check it.</small><div className="flashcard-actions"><button onClick={() => update({ studyCards: state.studyCards.map((item) => item.id === card.id ? { ...item, reviews: item.reviews + 1, due: nextReviewDate({ id: item.id, due: item.due, reviews: item.reviews, intervalDays: Math.max(1, item.reviews) }, true) } : item) })}>I remembered it <Check size={14} /></button><button onClick={() => update({ studyCards: state.studyCards.map((item) => item.id === card.id ? { ...item, due: nextReviewDate({ id: item.id, due: item.due, reviews: item.reviews, intervalDays: 1 }, false) } : item) })}>Again</button></div></div>}</div><div className="panel module-card"><span className="overline">Study dashboard</span><h3>Keep the loop alive</h3><div className="study-stat"><BookOpen size={18} /><span><strong>{dueCardsCount(state.studyCards)}</strong> cards due today</span></div><div className="study-stat"><Target size={18} /><span><strong>62%</strong> syllabus progress</span></div><div className="study-stat"><Trophy size={18} /><span><strong>3</strong> mock tests logged</span></div><div className="study-stat"><CalendarDays size={18} /><span><strong>Next review</strong> {card?.due ?? 'none scheduled'}</span></div></div></section> }
const dueCardsCount = (cards: StudyCard[]) => cards.filter((card) => card.due <= today()).length
function Notes({ state, currentNote, selectedNote, setSelectedNote, addNote, updateNote, query }: { state: PersistedState; currentNote?: Note; selectedNote: Id | null; setSelectedNote: (id: Id) => void; addNote: () => void; updateNote: (patch: Partial<Note>) => void; query: string }) { return <section className="notes-layout panel"><aside className="notes-list"><div className="panel-heading"><h3>Notes</h3><button className="icon-button" onClick={addNote} aria-label="Add note"><Plus size={15} aria-hidden="true" /></button></div>{state.notes.filter((note) => note.title.toLowerCase().includes(query.toLowerCase())).map((note) => <button className={`note-row ${selectedNote === note.id ? 'selected' : ''}`} key={note.id} onClick={() => setSelectedNote(note.id)} aria-current={selectedNote === note.id ? 'page' : undefined}><strong>{note.title}</strong><small>{formatLocalDate(new Date(note.updatedAt))}</small></button>)}</aside><div className="note-editor">{currentNote ? <><label className="sr-only" htmlFor="note-title">Note title</label><input id="note-title" className="note-title-input" value={currentNote.title} onChange={(event) => updateNote({ title: event.target.value })} /><label className="sr-only" htmlFor="note-body">Note body</label><textarea id="note-body" value={currentNote.body} onChange={(event) => updateNote({ body: event.target.value })} placeholder="Start writing..." /><div className="note-footer"><span>{currentNote.body.split(/\s+/).filter(Boolean).length} words · autosaved locally</span><button className="text-button" onClick={() => updateNote({ pinned: !currentNote.pinned })}>{currentNote.pinned ? 'Unpin' : 'Pin note'}</button></div></> : <div className="empty-state">Create a note to start thinking.</div>}</div></section> }
function Ambient({ state, update, now }: { state: PersistedState; update: (patch: Partial<PersistedState>) => void; now: Date }) {
  return <section className="ambient-view"><div className="ambient-stage panel" style={{ background: `radial-gradient(circle at 70% 20%, ${ambientPresets.find((item) => item.id === state.ambient)?.color}, transparent 45%), #11111d` }}><div><span className="overline">Ambient workspace</span><h3>Let the room become quieter.</h3><p>Generated locally with Web Audio API. No music service or licensed track is connected.</p></div><div className="ambient-clock" aria-label="Local time">{formatLocalTime(now, { hour: '2-digit', minute: '2-digit' })}</div></div><div className="ambient-controls panel"><div className="preset-grid">{ambientPresets.map(({ id, label, color, icon: Icon }) => <button className={state.ambient === id ? 'selected' : ''} key={id} onClick={() => update({ ambient: id })} aria-pressed={state.ambient === id} style={{ '--preset': color } as React.CSSProperties}><Icon size={17} aria-hidden="true" /><span>{label}</span></button>)}</div><div className="volume-row"><button className={`sound-toggle ${state.soundOn ? 'selected' : ''}`} onClick={() => update({ soundOn: !state.soundOn })} aria-pressed={state.soundOn}><Volume2 size={16} aria-hidden="true" /> {state.soundOn ? 'Sound on' : 'Sound off'}</button><label className="sr-only" htmlFor="ambient-volume">Ambient volume</label><input id="ambient-volume" type="range" min="0" max="100" value={state.volume} onChange={(event) => update({ volume: Number(event.target.value) })} /><span>{state.volume}%</span></div></div></section>
}
function Assistant({ state, addTask, update }: { state: PersistedState; addTask: (title: string) => void; update: (patch: Partial<PersistedState>) => void }) {
  const [prompt, setPrompt] = useState('')
  const suggestions = ['Make a realistic plan for my open tasks', 'Break my highest-priority task into steps', 'Create a gentle study routine']
  const insight = buildLocalInsight(state.tasks, Math.round(state.sessions.reduce((sum, session) => sum + session.duration, 0) / 60))
  const plan = scheduleTasks(state.tasks.map((task) => ({ id: task.id, title: task.title, priority: task.priority, minutes: task.minutes, due: task.due, done: task.done }))).slice(0, 3)
  const status = aiAdapterStatus(state.aiProvider)
  return <section className="assistant-view"><div className="assistant-card panel"><Sparkles size={22} /><span className="overline">Optional intelligence</span><h3>A co-pilot that never gets in the way.</h3><p className="muted-copy">Pendulum works without AI. The deterministic local fallback is always available, and provider settings never imply an active network connection.</p><div className="achievement"><Sparkles size={16} /><span>{status.label}</span><strong>Local</strong></div><div className="insight-callout">{insight}</div><div className="assistant-input"><input value={prompt} onChange={(event) => setPrompt(event.target.value)} placeholder="Ask for a plan or breakdown..." /><button onClick={() => { if (prompt.trim()) { addTask(`AI idea: ${prompt.trim()}`); setPrompt('') } }}>Create task <Plus size={14} /></button></div><div className="suggestion-row">{suggestions.map((item) => <button key={item} onClick={() => setPrompt(item)}>{item}</button>)}</div></div><div className="panel module-card"><span className="overline">Local schedule suggestion</span><h3>Protect these blocks</h3><div className="session-history">{plan.map((item) => <div key={item.taskId}><span>{item.start}</span><strong>{item.title}</strong><em>{item.minutes} min</em></div>)}</div><label className="field-label">Provider configuration</label><select value={state.aiProvider} onChange={(event) => update({ aiProvider: event.target.value })}><option>Not configured</option><option>Local model</option><option>OpenAI-compatible backend</option><option>Anthropic-compatible backend</option></select><p className="muted-copy">{status.detail}</p><label className="field-label">Model label</label><input className="settings-input" value={state.aiModel} onChange={(event) => update({ aiModel: event.target.value })} /></div></section>
}

function Ecosystem({ state, update }: { state: PersistedState; update: (patch: Partial<PersistedState>) => void }) {
  const [websiteDraft, setWebsiteDraft] = useState('')
  const [now, setNow] = useState(() => Date.now())
  const profile = state.focusProfiles.find((item) => item.id === state.activeFocusProfileId) ?? state.focusProfiles[0]
  useEffect(() => { if (!state.room.active) return; const interval = window.setInterval(() => setNow(Date.now()), 1000); return () => window.clearInterval(interval) }, [state.room.active])
  if (!profile) return null
  const toggleRoom = () => update({ room: state.room.active ? { active: false, participants: [] } : { active: true, startedAt: new Date().toISOString(), participants: [{ id: 'you', name: 'You', kind: 'you', joinedAt: new Date().toISOString() }, { id: 'simulated-1', name: 'Alex (simulated)', kind: 'simulated', joinedAt: new Date().toISOString() }] } })
  const addWebsite = () => { const next = addBlockedWebsite(profile, websiteDraft); update({ focusProfiles: state.focusProfiles.map((item) => item.id === next.id ? next : item) }); setWebsiteDraft('') }
  const toggleIntegration = (id: string) => update({ enabledIntegrations: state.enabledIntegrations.includes(id) ? state.enabledIntegrations.filter((item) => item !== id) : [...state.enabledIntegrations, id] })
  return <section className="ecosystem-grid"><div className="panel module-card"><span className="overline">Local body-doubling room</span><h3>{state.room.active ? 'Room in progress' : 'Work beside others, optionally.'}</h3><p className="muted-copy">Presence is simulated locally. No account, remote participant, or network room is created.</p><div className="room-presence"><div className="presence-avatar">PC</div><div><strong>{state.room.active ? `${Math.floor(roomDurationSeconds(state.room, now) / 60)} min session` : 'Personal space'}</strong><small>{state.room.participants.length} participant{state.room.participants.length === 1 ? '' : 's'} · local only</small></div><span className="live-dot">● {state.room.active ? 'Active' : 'Ready'}</span></div><div className="session-history">{state.room.participants.map((participant) => <div key={participant.id}><span>{participant.kind === 'simulated' ? 'Simulated' : 'Owner'}</span><strong>{participant.name}</strong><em>present</em></div>)}</div><button className="secondary-button" onClick={toggleRoom}><Users size={15} /> {state.room.active ? 'Leave room' : 'Join local room'}</button></div><div className="panel module-card"><span className="overline">Distraction management</span><h3>Choose a focus profile.</h3><select value={profile.id} onChange={(event) => update({ activeFocusProfileId: event.target.value })}>{state.focusProfiles.map((item) => <option value={item.id} key={item.id}>{item.name}</option>)}</select><p className="muted-copy">{profile.description} Browser and operating-system blocking still require explicit extensions or desktop permissions.</p><div className="quick-add"><input aria-label="Blocked website" value={websiteDraft} onChange={(event) => setWebsiteDraft(event.target.value)} onKeyDown={(event) => event.key === 'Enter' && addWebsite()} placeholder="Add website, e.g. example.com" /><button onClick={addWebsite} aria-label="Add blocked website"><Plus size={15} /></button></div><div className="blocked-list">{profile.blockedWebsites.map((website) => <button key={website} onClick={() => update({ focusProfiles: state.focusProfiles.map((item) => item.id === profile.id ? removeBlockedWebsite(item, website) : item) })}>{website} <X size={12} /></button>)}</div></div><div className="panel module-card"><span className="overline">Typed plugin architecture</span><h3>Extend without losing control.</h3>{integrationRegistry.map((integration) => <div className="plugin-row" key={integration.id}><Sparkles size={16} /><span><strong>{integration.name}</strong><small>{integration.description}</small></span><button className={`toggle ${state.enabledIntegrations.includes(integration.id) ? 'on' : ''}`} onClick={() => integration.status !== 'boundary' && toggleIntegration(integration.id)} disabled={integration.status === 'boundary'}>{integration.status === 'boundary' ? 'Boundary' : state.enabledIntegrations.includes(integration.id) ? 'On' : 'Off'}</button></div>)}</div><div className="panel module-card"><span className="overline">Integration boundaries</span><h3>{localSyncAdapter.status === 'offline' ? 'Offline mode' : 'Local-first mode'}</h3><p className="muted-copy">OAuth, cloud sync, remote AI, native OS blocking, and licensed music remain explicit adapter boundaries. Nothing here claims a real external connection.</p><div className="achievement"><CloudRain size={17} /><span>Sync adapter</span><strong>{localSyncAdapter.status}</strong></div></div></section>
}
function Settings({ state, update, exportData, importData, storageBackend, resetData }: { state: PersistedState; update: (patch: Partial<PersistedState>) => void; exportData: () => void; importData: () => void; storageBackend: string; resetData: () => void }) {
  const notificationStatus = getNotificationStatus()
  return <section className="settings-view">
    <LocalAccountSettings key={state.account?.id ?? 'new-profile'} account={state.account} update={update} />
    <div className="panel settings-card"><span className="overline">Appearance</span><h3>Make the workspace yours.</h3><div className="settings-row"><span>Accent colour</span><div className="swatches">{['#a66bff', '#ff7d9d', '#4cc9a5', '#55a8ff', '#ff9e67'].map((color) => <button className={state.accent === color ? 'selected' : ''} key={color} style={{ background: color }} onClick={() => update({ accent: color })} aria-label={`Use ${color}`} />)}</div></div><div className="settings-row"><span>Quiet hours</span><button className={`toggle ${state.quietHours ? 'on' : ''}`} onClick={() => update({ quietHours: !state.quietHours })}>{state.quietHours ? 'On' : 'Off'}</button></div></div>
    <div className="panel settings-card"><span className="overline">Data & privacy</span><h3>Your data belongs to you.</h3><p className="muted-copy">Pendulum is local-first. Export a complete JSON backup or restore one on another device.</p><div className="settings-actions"><button className="secondary-button" onClick={exportData}><Download size={15} /> Export all data</button><button className="secondary-button" onClick={importData}><Upload size={15} /> Restore backup</button><button className="secondary-button" onClick={resetData}><RotateCcw size={15} /> Reset local data</button></div><div className="settings-row"><span>Storage backend</span><strong>{storageBackend}</strong></div><div className="settings-row"><span>Sync status</span><strong>{localSyncAdapter.status === 'offline' ? 'Offline' : 'Local only · not configured'}</strong></div></div>
    <div className="panel settings-card"><span className="overline">Notifications</span><h3>Gentle reminders, by choice.</h3><p className="muted-copy">Timer completion notifications are optional and never request permission automatically.</p><div className="settings-row"><span>Browser permission</span><div className="settings-actions"><strong>{notificationStatus}</strong>{notificationStatus === 'default' && <button className="secondary-button" onClick={() => void requestNotificationPermission()}><Bell size={14} /> Allow</button>}</div></div></div>
    <div className="panel settings-card"><span className="overline">Wellbeing</span><h3>Progress without pressure.</h3><p className="muted-copy">Gamification is optional and intentionally gentle. You have {state.xp} XP and no streak penalties.</p><div className="achievement"><Trophy size={17} /><span>Focus foundation</span><strong>{state.completedFocus >= 1 ? 'Unlocked' : 'In progress'}</strong></div></div>
  </section>
}

function LocalAccountSettings({ account, update }: { account: LocalAccount | null; update: (patch: Partial<PersistedState>) => void }) {
  const [displayName, setDisplayName] = useState(account?.displayName ?? '')
  const [email, setEmail] = useState(account?.email ?? '')
  const [accountError, setAccountError] = useState('')
  const [confirmDelete, setConfirmDelete] = useState(false)
  const saveAccount = () => {
    const savedAccount = createLocalAccount(account?.id ?? crypto.randomUUID(), displayName, email, account?.createdAt)
    if (!savedAccount) { setAccountError('Enter a name of 2–48 characters and, if provided, a valid email address.'); return }
    update({ account: savedAccount }); setDisplayName(savedAccount.displayName); setEmail(savedAccount.email); setAccountError('')
  }
  const deleteAccount = () => { update({ account: null }); setConfirmDelete(false) }
  return <>
    <div className="panel settings-card">
      <span className="overline">Local account</span><h3>{account ? `Welcome, ${account.displayName}.` : 'Create your Pendulum profile.'}</h3>
      <p className="muted-copy">This profile is saved only in this browser and included in your local backup. It is not a sign-in account: there is no password, server, recovery, or multi-device sync.</p>
      <label className="field-label" htmlFor="account-display-name">Display name</label><input id="account-display-name" className="settings-input" autoComplete="name" maxLength={48} value={displayName} onChange={(event) => setDisplayName(event.target.value)} placeholder="Your name" />
      <label className="field-label" htmlFor="account-email">Email label <span>(optional; not verified or transmitted)</span></label><input id="account-email" className="settings-input" type="email" autoComplete="email" value={email} onChange={(event) => setEmail(event.target.value)} placeholder="you@example.com" />
      {accountError && <p className="form-error" role="alert">{accountError}</p>}
      <div className="settings-actions"><button className="secondary-button" onClick={saveAccount}>{account ? 'Save profile' : 'Create local profile'}</button>{account && !confirmDelete && <button className="secondary-button" onClick={() => setConfirmDelete(true)}>Delete local profile</button>}{confirmDelete && <><span role="alert">Delete this profile from this browser?</span><button className="secondary-button" onClick={deleteAccount}>Confirm delete</button><button className="text-button" onClick={() => setConfirmDelete(false)}>Cancel</button></>}</div>
      {account && <div className="settings-row"><span>Profile created</span><strong>{formatLocalDate(new Date(account.createdAt))} · {account.initials}</strong></div>}
      <div className="achievement"><Users size={17} /><span>Authentication</span><strong>Local profile only</strong></div>
    </div>
  </>
}

export default App
