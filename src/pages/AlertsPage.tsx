import { useEffect, useState } from 'react'
import type { ComponentType, ReactNode } from 'react'
import { Bell, CheckCircle2, RefreshCw } from 'lucide-react'
import { apiFetch } from '../api/client'
type AlertsPageProps = { PageHeader: ComponentType<{ eyebrow: string; title: string; description: string; action?: ReactNode }> }

export default function AlertsPage({ PageHeader }: AlertsPageProps) {
  const [alerts, setAlerts] = useState<Array<{ id: string; title: string; detail: string; severity: string; state: string; created_at: string }>>([])
  const load = () => apiFetch<typeof alerts>('/api/alerts').then(setAlerts).catch(() => setAlerts([]))
  useEffect(() => { load() }, [])
  return <><div className="demo-banner"><Bell size={15} /><span><strong>{alerts.length ? 'Live admin notifications' : 'No active notifications'}</strong> Device review, promotion, and data-quality events are stored in the backend alert center.</span></div><PageHeader eyebrow="Operations · alerts" title="Alerts" description="Review active conditions across your monitoring network." action={<button className="button ghost" onClick={load}><RefreshCw size={14} /> Refresh alerts</button>} /><section className="panel alerts-table"><div className="table-row table-head"><span>Alert</span><span>Detail</span><span>Triggered</span><span>Severity</span><span>State</span><span /></div>{alerts.length === 0 ? <div className="empty-module"><CheckCircle2 size={24} className="cyan-icon" /><h2>Alert center is clear</h2><p>New device readings waiting for review will notify the administrator here.</p></div> : alerts.map((alert) => <div className="table-row" key={alert.id}><span className="alert-title"><span className={`alert-icon ${alert.severity === 'critical' ? 'red' : alert.severity === 'warning' ? 'amber' : 'green'}`}><Bell size={13} /></span><strong>{alert.title}</strong></span><span>{alert.detail}</span><span className="muted-cell">{new Date(alert.created_at).toLocaleString()}</span><span><span className={`severity ${alert.severity}`}>{alert.severity}</span></span><span><span className={`state ${alert.state}`}>{alert.state}</span></span><span /></div>)}</section></>
}
