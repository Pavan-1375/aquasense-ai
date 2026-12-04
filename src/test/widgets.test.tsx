import { fireEvent, render, screen } from '@testing-library/react'
import { Activity } from 'lucide-react'
import { describe, expect, it, vi } from 'vitest'
import { Field, MetricCard } from '../components/widgets'

describe('shared AquaSense widgets', () => {
  it('renders a metric card with its value and supporting detail', () => {
    render(<MetricCard label="Live site" value="Linked" detail="Browser location active" icon={<Activity />} />)

    expect(screen.getByText('Live site')).toBeInTheDocument()
    expect(screen.getByText('Linked')).toBeInTheDocument()
    expect(screen.getByText('Browser location active')).toBeInTheDocument()
  })

  it('renders a labelled numeric field and forwards changes', () => {
    const onChange = vi.fn()
    render(<Field label="TDS" unit="ppm" value="284" onChange={onChange} />)

    const input = screen.getByDisplayValue('284')
    expect(input).toHaveAttribute('type', 'number')
    fireEvent.change(input, { target: { value: '300' } })
    expect(onChange).toHaveBeenCalledWith('300')
  })
})
