import { render, screen } from '@testing-library/react'
import type { ReactNode } from 'react'
import { describe, expect, it } from 'vitest'
import HelpPage from '../pages/HelpPage'

function Header({ title }: { eyebrow: string; title: string; description: string; action?: ReactNode }) { return <header><h1>{title}</h1></header> }

describe('HelpPage', () => {
  it('renders setup and troubleshooting guidance without network calls', () => {
    render(<HelpPage PageHeader={Header} />)
    expect(screen.getByRole('heading', { name: 'Help and support' })).toBeInTheDocument()
    expect(screen.getByText('Run the full stack')).toBeInTheDocument()
    expect(screen.getByText('Hardware offline')).toBeInTheDocument()
  })
})
