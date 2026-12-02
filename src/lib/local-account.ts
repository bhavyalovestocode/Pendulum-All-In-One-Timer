export type LocalAccount = {
  id: string
  displayName: string
  email: string
  initials: string
  createdAt: string
  onboardingCompleted: boolean
}

export function getInitials(displayName: string): string {
  return displayName.trim().split(/\s+/).filter(Boolean).slice(0, 2).map((part) => part[0].toUpperCase()).join('')
}

export function createLocalAccount(
  id: string,
  displayName: string,
  email = '',
  createdAt = new Date().toISOString(),
): LocalAccount | null {
  const name = displayName.trim().replace(/\s+/g, ' ')
  const normalizedEmail = email.trim().toLowerCase()
  if (name.length < 2 || name.length > 48) return null
  if (normalizedEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedEmail)) return null
  return {
    id,
    displayName: name,
    email: normalizedEmail,
    initials: getInitials(name),
    createdAt,
    onboardingCompleted: true,
  }
}
