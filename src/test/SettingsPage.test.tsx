import { fireEvent, render, screen } from '@testing-library/react'
import type { ReactNode } from 'react'
import { describe, expect, it, vi } from 'vitest'
import SettingsPage from '../pages/SettingsPage'

function Header({ title }: { eyebrow: string; title: string; description: string; action?: ReactNode }) { return <header><h1>{title}</h1></header> }

const props = { account: { name: 'Pavan', email: 'pavan@example.com', role: 'user' } as never, theme: 'light' as const, onThemeChange: vi.fn(), location: null, geoStatus: 'idle' as const, requestLocation: vi.fn(), onSignOut: vi.fn(), modelProfile: { version: 'screening-wqi-0.2', featureOrder: ['pH', 'TDS_mg_L'], classes: ['Excellent', 'Good'], source: 'Four-parameter screening profile' }, parameterConfig: [{ key: 'pH', name: 'pH', short: 'pH', unit: 'pH', precision: 2, min: 0, max: 14, standard: { good: 8.5, warn: 9.5, direction: 'range' as const, lower: 6.5, upper: 8.5 }, color: '#222' }] as never, PageHeader: Header }

describe('SettingsPage', () => {
  it('renders settings and forwards theme selection', () => {
    render(<SettingsPage {...props} />)
    expect(screen.getByRole('heading', { name: 'Settings' })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: /Dark/ }))
    expect(props.onThemeChange).toHaveBeenCalledWith('dark')
  })
})
