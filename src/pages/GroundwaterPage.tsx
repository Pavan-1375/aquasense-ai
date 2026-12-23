import type { ComponentType, ReactNode } from 'react'
import { useEffect, useState } from 'react'
import { Activity, ArrowDownRight, Gauge, MapPinned } from 'lucide-react'
import { apiFetch } from '../api/client'
import { MetricCard } from '../components/widgets'
import type { Role, SelectedStation, HistoricalGroundwaterRow } from '../types/domain'
import { loadHistoricalGroundwater } from '../types/domain'

type HeaderProps = { eyebrow: string; title: string; description: string; action?: ReactNode }
export type GroundwaterPageProps = { role: Role; selectedStation: SelectedStation | null; PageHeader: ComponentType<HeaderProps> }

export default function GroundwaterPage({ selectedStation, PageHeader }: GroundwaterPageProps) {
  const [rows, setRows] = useState<HistoricalGroundwaterRow[]>([])
  const [level, setLevel] = useState<number | null>(null)
  useEffect(() => {
    void loadHistoricalGroundwater().then(setRows).catch(() => setRows([]))
    void apiFetch<{ latest_measurement?: { water_level_percent?: number | null } }>('/api/dashboard').then((data) => setLevel(data.latest_measurement?.water_level_percent ?? null)).catch(() => setLevel(null))
  }, [])
  const stationRows = rows.filter((row) => !selectedStation || (row.station_name === selectedStation.station_name && row.state === selectedStation.state)).sort((a, b) => a.measured_at.localeCompare(b.measured_at))
  const latest = stationRows.at(-1)?.groundwater_level_m ?? null
  const recent = stationRows.slice(-30)
  const trend = recent.length > 1 ? recent.at(-1)!.groundwater_level_m - recent[0].groundwater_level_m : null
  const mean = (items: HistoricalGroundwaterRow[]) => items.length ? items.reduce((sum, row) => sum + row.groundwater_level_m, 0) / items.length : null
  const average24 = mean(recent.slice(-1))
  const average7 = mean(recent.slice(-7))
  return <><PageHeader eyebrow="Groundwater · level" title="Groundwater level" description="Current approved groundwater status and depletion outlook" /><section className="panel module-card"><div className="panel-heading"><div><div className="eyebrow">Selected station · dataset stream</div><h2>Groundwater level of {selectedStation?.station_name ?? stationRows[0]?.station_name ?? 'station'}</h2><p className="module-copy">Historical dataset values are calibrated in metres, not live ESP32 data.</p></div><span className="quality-badge good"><MapPinned size={14} />Mapped station</span></div><div className="metric-grid"><MetricCard label="Latest level" value={latest == null ? '—' : `${latest.toFixed(2)} m`} detail="Latest station record" icon={<Gauge size={17} />} /><MetricCard label="24-hour average" value={average24 == null ? '—' : `${average24.toFixed(2)} m`} detail="Latest 24-hour record" icon={<Activity size={17} />} /><MetricCard label="7-day average" value={average7 == null ? '—' : `${average7.toFixed(2)} m`} detail="Recent 7-day records" icon={<Activity size={17} />} /><MetricCard label="30-day trend" value={trend == null ? '—' : `${trend > 0 ? '+' : ''}${trend.toFixed(2)} m`} detail={trend != null && trend < 0 ? 'Falling level' : 'Rising or stable'} icon={<ArrowDownRight size={17} />} /><MetricCard label="Live storage" value={level == null ? 'Awaiting data' : `${level.toFixed(1)}%`} detail="Approved backend reading" icon={<Gauge size={17} />} /></div></section></>
}
