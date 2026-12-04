import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import type { ReactNode } from 'react'
import { describe, expect, it, vi } from 'vitest'
import DevicesPage from '../pages/DevicesPage'

vi.mock('../api/client', () => ({
  apiFetch: vi.fn((path: string, options?: RequestInit) => {
    if (options?.method === 'POST') return Promise.resolve({})
    if (path === '/api/devices') return Promise.resolve([])
    return Promise.resolve({})
  }),
}))

function Header({ title, action }: { title: string; action?: ReactNode }) {
  return <header><h1>{title}</h1>{action}</header>
}

describe('DevicesPage', () => {
  it('loads the registry and shows the empty state', async () => {
    render(<DevicesPage role="user" location={null} selectedStation={null} PageHeader={Header} />)
    expect(await screen.findByText('No registered devices')).toBeInTheDocument()
    expect(screen.getByText('Read only')).toBeInTheDocument()
  })

  it('registers a device from the admin form', async () => {
    render(<DevicesPage role="admin" location={null} selectedStation={null} PageHeader={Header} />)
    fireEvent.change(screen.getByLabelText('Device name'), { target: { value: 'Borewell sensor' } })
    fireEvent.change(screen.getByLabelText('Device ingestion key'), { target: { value: 'test-key' } })
    fireEvent.click(screen.getByRole('button', { name: /register/i }))
    await waitFor(() => expect(screen.getByLabelText('Device name')).toHaveValue(''))
  })
})
