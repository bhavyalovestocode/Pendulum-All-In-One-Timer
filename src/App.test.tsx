import { fireEvent, render, screen } from '@testing-library/react'
import { beforeEach, describe, expect, it } from 'vitest'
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
