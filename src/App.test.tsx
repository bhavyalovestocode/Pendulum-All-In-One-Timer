import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import App from './App'

describe('Pendulum foundation', () => {
  beforeEach(() => localStorage.clear())

  it('opens the workspace from the landing page', () => {
    render(<App />)
    fireEvent.click(screen.getByRole('button', { name: /enter your workspace/i }))
    expect(screen.getByText('A clear place to begin.')).toBeInTheDocument()
    expect(screen.getByText('Begin session')).toBeInTheDocument()
  })

  it('starts and pauses the focus timer', () => {
    render(<App />)
    fireEvent.click(screen.getByRole('button', { name: /enter your workspace/i }))
    fireEvent.click(screen.getByRole('button', { name: /begin session/i }))
    expect(screen.getByRole('button', { name: /pause/i })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: /pause/i }))
    expect(screen.getByRole('button', { name: /begin session/i })).toBeInTheDocument()
  })

  it('edits timer duration and shares it with fullscreen, reset, and local persistence', async () => {
    render(<App />)
    fireEvent.click(screen.getByRole('button', { name: /enter your workspace/i }))

    const duration = await screen.findByRole('spinbutton', { name: /focus duration in minutes/i })
    fireEvent.change(duration, { target: { value: '40' } })
    expect(duration).toHaveValue(40)
    expect(screen.getByText('40:00')).toBeInTheDocument()
    await waitFor(() => {
      expect(JSON.parse(localStorage.getItem('pendulum-state-v2') ?? '{}').timerDurations.focus).toBe(40 * 60)
    })

    fireEvent.click(screen.getByRole('button', { name: /open fullscreen timer/i }))
    const dialog = screen.getByRole('dialog', { name: /fullscreen timer/i })
    expect(within(dialog).getByRole('spinbutton', { name: /focus duration in minutes/i })).toHaveValue(40)
    expect(within(dialog).getByRole('timer', { name: '40:00 remaining' })).toBeInTheDocument()
    fireEvent.click(within(dialog).getByRole('button', { name: /reset timer/i }))
    expect(within(dialog).getByRole('timer', { name: '40:00 remaining' })).toBeInTheDocument()
  })

  it('restores custom timer durations from a JSON backup', async () => {
    const { container } = render(<App />)
    fireEvent.click(screen.getByRole('button', { name: /enter your workspace/i }))
    fireEvent.click(screen.getByRole('button', { name: /settings/i }))

    const backup = new File([JSON.stringify({ timerDurations: { focus: 50 * 60, short: 8 * 60 } })], 'backup.json', { type: 'application/json' })
    const fileInput = container.querySelector<HTMLInputElement>('input[type="file"]')
    expect(fileInput).not.toBeNull()
    fireEvent.change(fileInput!, { target: { files: [backup] } })
    expect(await screen.findByText('Backup restored')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: /overview/i }))
    expect(screen.getByRole('spinbutton', { name: /focus duration in minutes/i })).toHaveValue(50)
    fireEvent.click(screen.getByRole('button', { name: /short break/i }))
    expect(screen.getByRole('spinbutton', { name: /short break duration in minutes/i })).toHaveValue(8)
  })

  it('opens the fullscreen timer, switches displays, and exits with Escape', () => {
    render(<App />)
    fireEvent.click(screen.getByRole('button', { name: /enter your workspace/i }))
    fireEvent.click(screen.getByRole('button', { name: /open fullscreen timer/i }))

    const dialog = screen.getByRole('dialog', { name: /fullscreen timer/i })
    expect(document.body).toHaveStyle({ overflow: 'hidden' })
    expect(within(dialog).getByRole('status')).toHaveTextContent(/windowed mode/i)
    expect(within(dialog).getByRole('button', { name: /ambient scene/i })).toHaveAttribute('aria-pressed', 'true')
    expect(within(dialog).getByRole('timer', { name: '25:00 remaining' })).toBeInTheDocument()

    fireEvent.click(within(dialog).getByRole('button', { name: /flip clock/i }))
    expect(within(dialog).getByRole('timer', { name: '25:00 remaining' })).toBeInTheDocument()
    fireEvent.click(within(dialog).getByRole('button', { name: /focus mode/i }))
    fireEvent.click(within(dialog).getByRole('button', { name: /begin session/i }))
    expect(within(dialog).getByRole('button', { name: /pause timer/i })).toBeInTheDocument()

    fireEvent.keyDown(window, { key: 'Escape' })
    expect(screen.queryByRole('dialog', { name: /fullscreen timer/i })).not.toBeInTheDocument()
    expect(document.body).not.toHaveStyle({ overflow: 'hidden' })
    expect(screen.getByRole('button', { name: /open fullscreen timer/i })).toHaveFocus()
  })

  it('uses the existing ambient scene and sound settings in fullscreen', () => {
    render(<App />)
    fireEvent.click(screen.getByRole('button', { name: /enter your workspace/i }))
    fireEvent.click(screen.getByRole('button', { name: /open fullscreen timer/i }))
    const dialog = screen.getByRole('dialog', { name: /fullscreen timer/i })

    fireEvent.click(within(dialog).getByRole('button', { name: /use rainy window scene/i }))
    expect(within(dialog).getByRole('button', { name: /use rainy window scene/i })).toHaveAttribute('aria-pressed', 'true')
    fireEvent.click(within(dialog).getByRole('button', { name: /turn ambient sound on/i }))
    expect(within(dialog).getByRole('button', { name: /turn ambient sound off/i })).toHaveAttribute('aria-pressed', 'true')
    fireEvent.change(within(dialog).getByRole('slider', { name: /ambient volume/i }), { target: { value: '55' } })
    expect(within(dialog).getByRole('slider', { name: /ambient volume/i })).toHaveValue('55')
  })

  it('keeps elapsed time when pausing and resuming the fullscreen stopwatch', () => {
    vi.useFakeTimers()
    try {
      render(<App />)
      fireEvent.click(screen.getByRole('button', { name: /enter your workspace/i }))
      fireEvent.click(screen.getByRole('button', { name: /stopwatch/i }))
      fireEvent.click(screen.getByRole('button', { name: /open fullscreen timer/i }))
      const dialog = screen.getByRole('dialog', { name: /fullscreen timer/i })
      fireEvent.click(within(dialog).getByRole('button', { name: /begin session/i }))

      act(() => vi.advanceTimersByTime(2200))
      expect(within(dialog).getByRole('timer', { name: '2 seconds elapsed' })).toBeInTheDocument()
      fireEvent.click(within(dialog).getByRole('button', { name: /pause timer/i }))
      fireEvent.click(within(dialog).getByRole('button', { name: /begin session/i }))
      act(() => vi.advanceTimersByTime(1100))
      expect(within(dialog).getByRole('timer', { name: '3 seconds elapsed' })).toBeInTheDocument()
    } finally {
      vi.useRealTimers()
    }
  })

  it('adds and completes a task', () => {
    render(<App />)
    fireEvent.click(screen.getByRole('button', { name: /enter your workspace/i }))
    const input = screen.getByPlaceholderText(/add a task to your day/i)
    fireEvent.change(input, { target: { value: 'Plan the launch' } })
    fireEvent.keyDown(input, { key: 'Enter' })
    expect(screen.getByText('Plan the launch')).toBeInTheDocument()
    fireEvent.click(screen.getAllByRole('button', { name: /complete task/i }).at(-1)!)
    expect(screen.getByText('Plan the launch')).toHaveClass('task-title')
  })

  it('resets persisted data from settings', async () => {
    localStorage.setItem('pendulum-state-v2', JSON.stringify({ tasks: [] }))
    render(<App />)
    fireEvent.click(screen.getByRole('button', { name: /enter your workspace/i }))
    fireEvent.click(screen.getByRole('button', { name: /settings/i }))
    fireEvent.click(screen.getByRole('button', { name: /reset local data/i }))
    expect(await screen.findByText('Local data reset')).toBeInTheDocument()
  })

  it('runs the local ambient controls and preserves the generated-sound boundary', () => {
    render(<App />)
    fireEvent.click(screen.getByRole('button', { name: /enter your workspace/i }))
    fireEvent.click(screen.getByRole('button', { name: /ambient/i }))
    expect(screen.getByText(/generated locally with web audio api/i)).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: /sound off/i }))
    expect(screen.getByRole('button', { name: /sound on/i })).toBeInTheDocument()
  })

  it('edits a local focus profile and joins the simulated room', () => {
    render(<App />)
    fireEvent.click(screen.getByRole('button', { name: /enter your workspace/i }))
    fireEvent.click(screen.getByRole('button', { name: /ecosystem/i }))
    fireEvent.click(screen.getByRole('button', { name: /join local room/i }))
    expect(screen.getByText(/room in progress/i)).toBeInTheDocument()
    const websiteInput = screen.getByPlaceholderText(/add website/i)
    fireEvent.change(websiteInput, { target: { value: 'https://www.example.com/path' } })
    fireEvent.keyDown(websiteInput, { key: 'Enter' })
    expect(screen.getByText('example.com')).toBeInTheDocument()
  })

  it('creates and deletes a browser-local account profile', async () => {
    render(<App />)
    fireEvent.click(screen.getByRole('button', { name: /enter your workspace/i }))
    fireEvent.click(screen.getByRole('button', { name: /settings/i }))
    fireEvent.change(screen.getByLabelText(/display name/i), { target: { value: 'Ada Lovelace' } })
    fireEvent.change(screen.getByLabelText(/email label/i), { target: { value: 'ada@example.com' } })
    fireEvent.click(screen.getByRole('button', { name: /create local profile/i }))
    expect(await screen.findByText('Welcome, Ada Lovelace.')).toBeInTheDocument()
    expect(screen.getByText(/local profile only/i)).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: /delete local profile/i }))
    fireEvent.click(screen.getByRole('button', { name: /confirm delete/i }))
    expect(screen.getByText('Create your Pendulum profile.')).toBeInTheDocument()
  })

  it('shows validation feedback for an invalid local profile email', async () => {
    render(<App />)
    fireEvent.click(screen.getByRole('button', { name: /enter your workspace/i }))
    fireEvent.click(screen.getByRole('button', { name: /settings/i }))
    fireEvent.change(screen.getByLabelText(/display name/i), { target: { value: 'Ada' } })
    fireEvent.change(screen.getByLabelText(/email label/i), { target: { value: 'invalid' } })
    fireEvent.click(screen.getByRole('button', { name: /create local profile/i }))
    expect(await screen.findByRole('alert')).toHaveTextContent(/valid email address/i)
  })
})
