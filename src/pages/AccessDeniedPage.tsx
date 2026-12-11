import type { ComponentType, ReactNode } from 'react'
import { ShieldCheck } from 'lucide-react'

type AccessDeniedPageProps = { PageHeader: ComponentType<{ eyebrow: string; title: string; description: string; action?: ReactNode }> }

export default function AccessDeniedPage({ PageHeader }: AccessDeniedPageProps) {
  return <><PageHeader eyebrow="Administration" title="Access restricted" description="This area is available only to administrator accounts." /><section className="panel module-card empty-module"><ShieldCheck size={26} className="cyan-icon" /><h2>Administrator permission required</h2><p>Sign in with the workspace administrator account to manage users, devices and system health.</p></section></>
}
