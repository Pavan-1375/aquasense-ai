import { render, screen } from '@testing-library/react'
import type { ReactNode } from 'react'
import { describe, expect, it } from 'vitest'
import EducationPage from '../pages/EducationPage'

function Header({ title, description }: { eyebrow: string; title: string; description: string; action?: ReactNode }) {
  return <header><h1>{title}</h1><p>{description}</p></header>
}

describe('EducationPage', () => {
  it('renders the three evidence-guidance resources without network calls', () => {
    render(<EducationPage PageHeader={Header} />)
    expect(screen.getByRole('heading', { name: 'Education and resources' })).toBeInTheDocument()
    expect(screen.getByText('Understand quality screening')).toBeInTheDocument()
    expect(screen.getByText('Read depletion risk')).toBeInTheDocument()
    expect(screen.getByText('Review the evidence boundary')).toBeInTheDocument()
  })
})
