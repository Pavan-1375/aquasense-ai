import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import type { ReactNode } from 'react'
import { describe, expect, it, vi } from 'vitest'
import DashboardPage from '../pages/DashboardPage'
import AdminPage from '../pages/AdminPage'
function Header({ title, action }: { title: string; action?: ReactNode }) { return <header><h1>{title}</h1>{action}</header> }
vi.mock('../api/client', () => ({ apiFetch: vi.fn((path: string) => path.includes('stats') ? Promise.resolve({ total_users: 2, total_submissions: 1 }) : path.includes('submissions') ? Promise.resolve({ items: [] }) : Promise.resolve([])) }))
const LiveMap = () => <div>map primitive</div>
const AdminUpdates = () => <div>review updates</div>
const account = { id: 'a', name: 'Admin', email: 'a@test.local', role: 'admin' as const, lastLocation: null }
describe('Batch 7 pages', () => {
  it('renders dashboard and navigates to quality', () => { const navigate = vi.fn(); render(<DashboardPage navigate={navigate} prediction={{ label: 'Good', confidence: null }} dashboard={null} values={{ pH: 7.3 }} location={null} geoStatus="idle" requestLocation={vi.fn()} onSelectLocation={vi.fn()} onSelectStation={vi.fn()} role="admin" updates={[]} onReviewUpdate={vi.fn()} accounts={[account]} PageHeader={Header} LiveMap={LiveMap} AdminUpdatePanel={AdminUpdates} />); fireEvent.click(screen.getByRole('button', { name: /open quality analysis/i })); expect(navigate).toHaveBeenCalledWith('quality') })
  it('loads admin queue and shows clear state', async () => { render(<AdminPage accounts={[account]} currentAccountId="a" PageHeader={Header} />); expect(await screen.findByText('Queue is clear')).toBeInTheDocument(); expect(screen.getByText('Administration')).toBeInTheDocument() })
})
