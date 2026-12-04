import { render, screen, waitFor } from '@testing-library/react'
import type { ReactNode } from 'react'
import { describe, expect, it, vi } from 'vitest'
import LiveMonitoringPage from '../pages/LiveMonitoringPage'

vi.mock('../api/client', () => ({ apiFetch: vi.fn(() => Promise.resolve([])) }))
function Header({ title, action }: { title: string; action?: ReactNode }) { return <header><h1>{title}</h1>{action}</header> }

describe('LiveMonitoringPage', () => {
  it('shows the waiting state when no device packets are available', async () => {
    render(<LiveMonitoringPage location={null} geoStatus="idle" requestLocation={vi.fn()} role="user" PageHeader={Header} />)
    await waitFor(() => expect(screen.getByText('No online ESP32 devices')).toBeInTheDocument())
    expect(screen.getByText('Waiting')).toBeInTheDocument()
  })
})
