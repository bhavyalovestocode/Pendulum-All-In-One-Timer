# Pendulum — All In One Timer

Pendulum is a free, local-first productivity workspace for focused work, thoughtful planning, learning, and visible progress. It combines an animated focus timer with tasks, planning, goals, habits, analytics, notes, study cards, ambient scenes, optional AI configuration, and privacy tools.

## What is included

- Animated landing page and responsive application shell.
- Absolute-time focus timer with focus, break, countdown, and stopwatch modes.
- Fullscreen ambient, flip-clock, and distraction-minimal focus displays with Escape exit, browser fullscreen fallback, and local soundscape controls.
- Editable 1–180 minute durations for focus, short break, long break, and countdown timers, shared by regular and fullscreen controls and included in local persistence and JSON backups.
- Persistent tasks with priorities, project association, search, completion, and task-time estimates.
- Planner, two-week calendar, goals, habits, and measured focus analytics.
- Notes with autosaved editing, pinning, search, and word counts.
- Study dashboard with flashcard review tracking and due-card calculations.
- Ambient scene presets, volume controls, and saved workspace preferences.
- Optional AI provider/model configuration that never blocks core workflows.
- XP and achievement surface with non-punitive progress.
- Local JSON export/restore and quiet-hours settings.
- Installable PWA shell with offline app-shell caching; dynamic data remains in browser storage.
- Optional local profile with display name and unverified email label, stored only in this browser.

## Honest integration boundaries

Pendulum does not pretend that browser-only code can securely provide cloud sync, OAuth calendar/music integrations, native notifications, encrypted accounts, AI provider calls, licensed ambient audio, or operating-system website blocking. The current implementation provides:

- **Local persistence:** IndexedDB with localStorage and memory fallbacks, including migration from `pendulum-state` and `pendulum-state-v1`.
- **Offline installation:** a versioned service worker caches the app shell only; it does not sync data or make a backend available.
- **Notifications:** optional browser notifications after explicit permission; OS scheduling is not implemented.
- **Integrations:** cloud collaboration, calendar/music OAuth, remote AI providers, licensed audio, and OS/browser blocking require separate backend, OAuth credentials, licensed assets, extension permissions, or desktop code. UI labels such as “adapter” and “not configured” are intentional and are not claims of connectivity.
- **Accounts:** the profile in Settings is a local identity convenience only. Secure sign-in, password recovery, account verification, and multi-device identity require a real authentication backend and are not simulated.

## Development

```bash
npm install
npm run dev
```

Quality checks:

```bash
npm run build
npm run test
npm run lint
```

Core data is stored under the versioned `pendulum-state-v2` local-storage key. Use **Settings → Export all data** for a complete JSON backup; **Restore backup** imports it on another device.

The storage service prefers IndexedDB and falls back safely to localStorage or memory. Browser notifications are optional, requested only from Settings, and guarded when unsupported. Cloud sync is intentionally not configured: the app reports local/offline status and never transmits data without a future explicit adapter.
