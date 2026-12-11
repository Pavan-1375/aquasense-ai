import { render, screen } from '@testing-library/react'
import type { ReactNode } from 'react'
import { describe, expect, it, vi } from 'vitest'
import GroundwaterPage from '../pages/GroundwaterPage'

vi.mock('../api/client', () => ({ apiFetch: vi.fn(() => Promise.resolve({})) }))
vi.mock('../types/domain', async () => ({
  ...(await vi.importActual<typeof import('../types/domain')>('../types/domain')),
  loadHistoricalGroundwater: vi.fn(() => Promise.resolve([])),
}))
function Header({ title }: { title: string; action?: ReactNode }) { return <header><h1>{title}</h1></header> }

describe('GroundwaterPage', () => {
  it('renders the station intelligence shell without data', () => {
    render(<GroundwaterPage role="user" selectedStation={null} PageHeader={Header} />)
    expect(screen.getByRole('heading', { name: 'Groundwater level' })).toBeInTheDocument()
    expect(screen.getByText('Awaiting data')).toBeInTheDocument()
  })
})
