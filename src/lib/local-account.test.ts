import { describe, expect, it } from 'vitest'
import { createLocalAccount, getInitials } from './local-account'

describe('local account profiles', () => {
  it('normalizes a profile and creates avatar initials', () => {
    expect(createLocalAccount('id-1', '  Ada   Lovelace ', 'ADA@example.com', '2026-01-01')).toEqual({
      id: 'id-1',
      displayName: 'Ada Lovelace',
      email: 'ada@example.com',
      initials: 'AL',
      createdAt: '2026-01-01',
      onboardingCompleted: true,
    })
  })

  it('accepts a name without email but rejects invalid fields', () => {
    expect(createLocalAccount('id-1', 'Ada')?.email).toBe('')
    expect(createLocalAccount('id-1', 'A')).toBeNull()
    expect(createLocalAccount('id-1', 'Ada', 'not-an-email')).toBeNull()
    expect(getInitials('  ')).toBe('')
  })
})
