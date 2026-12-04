import { render, screen } from '@testing-library/react'
import type { ReactNode } from 'react'
import { describe, expect, it, vi } from 'vitest'
import AlertsPage from '../pages/AlertsPage'

vi.mock('../api/client', () => ({ apiFetch: vi.fn(() => Promise.resolve([])) }))

function Header({ title, action }: { eyebrow: string; title: string; description: string; action?: ReactNode }) {
  return <header><h1>{title}</h1>{action}</header>
}

describe('AlertsPage', () => {
  it('renders the empty alert state without making a real network request', async () => {
    render(<AlertsPage PageHeader={Header} />)
    expect(screen.getByRole('heading', { name: 'Alerts' })).toBeInTheDocument()
    expect(await screen.findByText('Alert center is clear')).toBeInTheDocument()
  })
})
