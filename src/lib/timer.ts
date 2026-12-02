export type TimedMode = 'focus' | 'short' | 'long' | 'countdown'
export type TimerDurations = Record<TimedMode, number>

export const DEFAULT_TIMER_DURATIONS: TimerDurations = {
  focus: 25 * 60,
  short: 5 * 60,
  long: 15 * 60,
  countdown: 10 * 60,
}

export const MIN_TIMER_DURATION_MINUTES = 1
export const MAX_TIMER_DURATION_MINUTES = 180

export function durationMinutesToSeconds(minutes: number): number | undefined {
  if (!Number.isInteger(minutes) || minutes < MIN_TIMER_DURATION_MINUTES || minutes > MAX_TIMER_DURATION_MINUTES) return undefined
  return minutes * 60
}

export function normalizeTimerDurations(value: unknown): TimerDurations {
  const durations = { ...DEFAULT_TIMER_DURATIONS }
  if (!value || typeof value !== 'object') return durations

  for (const mode of Object.keys(durations) as TimedMode[]) {
    const seconds = (value as Record<string, unknown>)[mode]
    if (typeof seconds === 'number' && durationMinutesToSeconds(seconds / 60) !== undefined) durations[mode] = seconds
  }
  return durations
}
