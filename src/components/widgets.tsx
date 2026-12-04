import type { ReactNode } from "react";
import { ArrowUpRight } from "lucide-react";

export function MetricCard({ label, value, detail, icon, trend, positive, tone }: { label: string; value: string; detail: string; icon: ReactNode; trend?: string; positive?: boolean; tone?: string }) { return <div className={`metric-card ${tone ?? ''}`}><div className="metric-top"><span className="metric-icon">{icon}</span>{trend && <span className={`metric-trend ${positive ? 'positive' : ''}`}><ArrowUpRight size={13} />{trend}</span>}</div><strong className="metric-value">{value}</strong><span className="metric-label">{label}</span><span className="metric-detail">{detail}</span></div> }

export function Field({ label, unit, value, onChange, min, max, step, optional }: { label: string; unit: string; value: string; onChange: (value: string) => void; min?: string; max?: string; step?: string; optional?: boolean }) {
  return <label>{label}{optional && <span className="optional-label">Optional</span>}<div className="unit-input"><input type="number" value={value} min={min} max={max} step={step} onChange={(event) => onChange(event.target.value)} placeholder="—" /><span>{unit}</span></div></label>
}

