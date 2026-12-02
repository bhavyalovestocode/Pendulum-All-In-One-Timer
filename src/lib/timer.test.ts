import { describe, expect, it } from 'vitest'
import { DEFAULT_TIMER_DURATIONS, MAX_TIMER_DURATION_MINUTES, durationMinutesToSeconds, normalizeTimerDurations } from './timer'

describe('custom timer durations', () => {
  it('converts whole minutes within the supported range', () => {
    expect(durationMinutesToSeconds(42)).toBe(2520)
    expect(durationMinutesToSeconds(1)).toBe(60)
    expect(durationMinutesToSeconds(MAX_TIMER_DURATION_MINUTES)).toBe(10800)
    expect(durationMinutesToSeconds(0)).toBeUndefined()
    expect(durationMinutesToSeconds(1.5)).toBeUndefined()
    expect(durationMinutesToSeconds(MAX_TIMER_DURATION_MINUTES + 1)).toBeUndefined()
  })

  it('fills missing modes and ignores invalid restored values', () => {
    expect(normalizeTimerDurations({ focus: 2400, short: -10, countdown: 'bad' })).toEqual({
      ...DEFAULT_TIMER_DURATIONS,
      focus: 2400,
    })
  })
})
