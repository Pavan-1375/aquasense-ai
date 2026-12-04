import { render, screen } from '@testing-library/react'
import type { ReactNode } from 'react'
import { describe, expect, it } from 'vitest'
import AccessDeniedPage from '../pages/AccessDeniedPage'

function Header({ title }: { eyebrow: string; title: string; description: string; action?: ReactNode }) { return <header><h1>{title}</h1></header> }

describe('AccessDeniedPage', () => {
  it('renders the administrator-only message', () => {
    render(<AccessDeniedPage PageHeader={Header} />)
    expect(screen.getByRole('heading', { name: 'Access restricted' })).toBeInTheDocument()
    expect(screen.getByText('Administrator permission required')).toBeInTheDocument()
  })
})
