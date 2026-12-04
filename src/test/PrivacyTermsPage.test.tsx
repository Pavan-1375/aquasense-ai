import { render, screen } from '@testing-library/react'
import type { ReactNode } from 'react'
import { describe, expect, it } from 'vitest'
import PrivacyTermsPage from '../pages/PrivacyTermsPage'

function Header({ title }: { eyebrow: string; title: string; description: string; action?: ReactNode }) { return <header><h1>{title}</h1></header> }

describe('PrivacyTermsPage', () => {
  it('renders the privacy route content', () => {
    render(<PrivacyTermsPage kind="privacy" PageHeader={Header} />)
    expect(screen.getByRole('heading', { name: 'Privacy policy' })).toBeInTheDocument()
    expect(screen.getByText('How AquaSense handles data')).toBeInTheDocument()
  })

  it('renders the terms route content', () => {
    render(<PrivacyTermsPage kind="terms" PageHeader={Header} />)
    expect(screen.getByRole('heading', { name: 'Terms of service' })).toBeInTheDocument()
    expect(screen.getByText('Using AquaSense responsibly')).toBeInTheDocument()
  })
})
