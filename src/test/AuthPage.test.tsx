import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import AuthPage from '../pages/AuthPage'

const { backendAuth } = vi.hoisted(() => ({ backendAuth: vi.fn() }))
vi.mock('../api/client', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../api/client')>()
  return { ...actual, backendAuth, accountFromBackend: (user: unknown) => user }
})

describe('AuthPage', () => {
  it('switches to signup and validates the required fields', () => {
    render(<AuthPage accounts={[]} onAuthenticated={vi.fn()} />)
    fireEvent.click(screen.getByRole('button', { name: 'Create an account' }))
    expect(screen.getByRole('heading', { name: 'Create your AquaSense account' })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Create account' }))
    expect(screen.getByRole('alert')).toHaveTextContent('Enter your email to continue.')
  })

  it('submits sign in through the mocked backend client', async () => {
    backendAuth.mockResolvedValue({ user: { id: 'u1', name: 'Pavan', email: 'pavan@example.com', role: 'user' } })
    const onAuthenticated = vi.fn()
    render(<AuthPage accounts={[]} onAuthenticated={onAuthenticated} />)
    fireEvent.change(screen.getByLabelText('Email address'), { target: { value: 'pavan@example.com' } })
    fireEvent.change(screen.getByLabelText('Password'), { target: { value: 'password123' } })
    fireEvent.click(screen.getByRole('button', { name: 'Sign in' }))
    expect(await screen.findByRole('button', { name: 'Sign in' })).toBeInTheDocument()
    expect(backendAuth).toHaveBeenCalledWith('signin', expect.objectContaining({ email: 'pavan@example.com' }))
    expect(onAuthenticated).toHaveBeenCalled()
  })

  it('requests password recovery through the mocked fetch API', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(JSON.stringify({ message: 'Reset instructions sent' }), { status: 200 })))
    render(<AuthPage accounts={[]} onAuthenticated={vi.fn()} />)
    fireEvent.click(screen.getByRole('button', { name: 'Forgot password?' }))
    fireEvent.change(screen.getByLabelText('Email address'), { target: { value: 'pavan@example.com' } })
    fireEvent.click(screen.getByRole('button', { name: 'Send recovery instructions' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('Reset instructions sent')
  })
})
