import { fireEvent, render, screen } from '@testing-library/react'
import type { ReactNode } from 'react'
import { describe, expect, it, vi } from 'vitest'
import HistoryPage from '../pages/HistoryPage'
import NotificationsPage from '../pages/NotificationsPage'
import ReportsPage from '../pages/ReportsPage'
import MapPage from '../pages/MapPage'

function Header({ title, action }: { title: string; action?: ReactNode }) {
  return <header><h1>{title}</h1>{action}</header>
}

vi.mock('../api/client', () => ({
  apiFetch: vi.fn(() => Promise.resolve({ enabled: false, timezone: 'Asia/Kolkata' })),
  backendUrl: 'https://api.example.test',
}))

vi.mock('../types/domain', async () => ({
  ...(await vi.importActual<typeof import('../types/domain')>('../types/domain')),
  loadHistoricalGroundwater: vi.fn(() => Promise.resolve([])),
}))

const parameters = [{ key: 'pH', name: 'pH', unit: 'pH', precision: 2 }]

describe('Batch 6 pages', () => {
  it('changes history range', () => {
    render(<HistoryPage values={{ pH: 7.3 }} location={null} selectedStation={null} parameterConfig={parameters} PageHeader={Header} />)
    fireEvent.click(screen.getByRole('button', { name: '7 days' }))
    expect(screen.getByText('7d')).toBeInTheDocument()
  })

  it('loads notification preferences', async () => {
    render(<NotificationsPage account={{ id: 'a', name: 'A', email: 'a@test.local', role: 'user', lastLocation: null }} PageHeader={Header} />)
    expect(await screen.findByText('Paused')).toBeInTheDocument()
  })

  it('renders reports and export controls', () => {
    render(<ReportsPage PageHeader={Header} />)
    expect(screen.getByRole('heading', { name: 'Reports and exports' })).toBeInTheDocument()
    expect(screen.getByText('Export CSV', { selector: 'button' })).toBeInTheDocument()
  })

  it('renders map through the injected map primitive', () => {
    const LiveMap = () => <div>map primitive</div>
    render(<MapPage location={null} geoStatus="idle" requestLocation={vi.fn()} onSelectLocation={vi.fn()} onSelectStation={vi.fn()} accounts={[]} PageHeader={Header} LiveMap={LiveMap} />)
    expect(screen.getByText('map primitive')).toBeInTheDocument()
  })
})
