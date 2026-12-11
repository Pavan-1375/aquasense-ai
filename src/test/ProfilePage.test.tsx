import { fireEvent, render, screen } from '@testing-library/react'
import type { ReactNode } from 'react'
import { describe, expect, it, vi } from 'vitest'
import ProfilePage from '../pages/ProfilePage'

const { apiFetch } = vi.hoisted(() => ({ apiFetch: vi.fn() }))
vi.mock('../api/client', () => ({ apiFetch }))

function Header({ title }: { eyebrow: string; title: string; description: string; action?: ReactNode }) { return <header><h1>{title}</h1></header> }

const account = { id: 'u1', name: 'Pavan', email: 'pavan@example.com', role: 'user', mobileNumber: '+919999999999' } as never

describe('ProfilePage', () => {
  it('renders profile fields and saves the edited name through the mocked API', async () => {
    apiFetch.mockResolvedValue({ name: 'Updated Pavan' })
    render(<ProfilePage account={account} onAccountUpdate={vi.fn()} PageHeader={Header} />)
    const name = screen.getByDisplayValue('Pavan')
    fireEvent.change(name, { target: { value: 'Updated Pavan' } })
    fireEvent.click(screen.getByRole('button', { name: 'Save profile' }))
    expect(await screen.findByRole('button', { name: 'Profile saved' })).toBeInTheDocument()
    expect(apiFetch).toHaveBeenCalledWith('/api/profile', expect.objectContaining({ method: 'PATCH' }))
  })
})
