import type { ComponentType, ReactNode } from 'react'
import { ArrowUpRight, Droplets, Gauge, ShieldCheck } from 'lucide-react'

type EducationPageProps = {
  PageHeader: ComponentType<{ eyebrow: string; title: string; description: string; action?: ReactNode }>
}

export default function EducationPage({ PageHeader }: EducationPageProps) {
  return <><PageHeader eyebrow="Learn · resources" title="Education and resources" description="Practical guidance for interpreting sensor screening and groundwater trends." /><div className="module-grid three"><section className="panel resource-card"><span className="resource-icon"><Droplets size={18} /></span><h2>Understand quality screening</h2><p>The current screening profile uses pH, TDS, turbidity and temperature. It is not a potability certification; laboratory testing remains necessary for health-critical decisions.</p><button className="text-button">View methodology <ArrowUpRight size={14} /></button></section><section className="panel resource-card"><span className="resource-icon"><Gauge size={18} /></span><h2>Read depletion risk</h2><p>Use consistent station readings, seasonal context and uncertainty. A transparent temporal trend forecast is not the same as a trained forecasting model.</p><button className="text-button">View forecast guidance <ArrowUpRight size={14} /></button></section><section className="panel resource-card"><span className="resource-icon"><ShieldCheck size={18} /></span><h2>Review the evidence boundary</h2><p>Every reading keeps its source, timestamp, location, validation state and approval history. Unapproved readings are excluded from official analytics.</p><button className="text-button">View limitations <ArrowUpRight size={14} /></button></section></div></>
}
