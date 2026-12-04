import type { ComponentType, ReactNode } from 'react'
import { useEffect, useState } from 'react'
import { AlertTriangle, MapPinned, RefreshCw, ShieldCheck, Zap } from 'lucide-react'
import { apiFetch } from '../api/client'
import { MetricCard } from '../components/widgets'
import { formatCoordinates } from '../utils'
import type { LiveLocation, Role, SelectedStation } from '../types/domain'

type HeaderProps = { eyebrow: string; title: string; description: string; action?: ReactNode }
type Device = { device_id: string; name: string; status: string; last_seen_at?: string | null }

export type DevicesPageProps = {
  role: Role
  location: LiveLocation | null
  selectedStation: SelectedStation | null
  PageHeader: ComponentType<HeaderProps>
}

export default function DevicesPage({ role, location, selectedStation, PageHeader }: DevicesPageProps) {
  const [deviceName, setDeviceName] = useState('')
  const [deviceId, setDeviceId] = useState('ESP32-001')
  const [ingestKey, setIngestKey] = useState('')
  const [devices, setDevices] = useState<Device[]>([])
  const [error, setError] = useState('')

  const load = () => apiFetch<Device[]>('/api/devices')
    .then(setDevices)
    .catch((error) => setError(error instanceof Error ? error.message : 'Could not load devices'))

  useEffect(() => { void load() }, [])

  const addDevice = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    setError('')
    try {
      await apiFetch('/api/devices', {
        method: 'POST',
        body: JSON.stringify({ device_id: deviceId.trim(), name: deviceName.trim(), device_type: 'ESP32', ingest_key: ingestKey }),
      })
      setDeviceName('')
      setIngestKey('')
      await load()
    } catch (error) {
      setError(error instanceof Error ? error.message : 'Device registration failed')
    }
  }

  return <>
    <PageHeader eyebrow="Iot · devices and stations" title="Devices and stations" description="Manage the backend device registry and live connection status." action={role === 'admin' ? <form className="inline-add-form" onSubmit={addDevice}><input aria-label="Device ID" value={deviceId} onChange={(event) => setDeviceId(event.target.value)} placeholder="ESP32-001" required /><input aria-label="Device name" value={deviceName} onChange={(event) => setDeviceName(event.target.value)} placeholder="Device name" required /><input aria-label="Device ingestion key" value={ingestKey} onChange={(event) => setIngestKey(event.target.value)} placeholder="Unique ingest key" required /><button className="button primary" type="submit"><Zap size={14} /> Register</button></form> : undefined} />
    <div className="module-grid three"><MetricCard label="Registered devices" value={String(devices.length)} detail="Backend device registry" icon={<Zap size={17} />} /><MetricCard label="Stations" value={location ? '1 selected' : 'Use map to set'} detail={location ? formatCoordinates(location) : 'Current test site'} icon={<MapPinned size={17} />} /><MetricCard label="Permissions" value={role === 'admin' ? 'Admin write' : 'Read only'} detail="Enforced by backend" icon={<ShieldCheck size={17} />} /></div>
    {selectedStation && <div className="setting-note"><MapPinned size={15} /> Selected station: {selectedStation.station_name}, {selectedStation.district}, {selectedStation.state}</div>}
    {error && <div className="form-message error"><AlertTriangle size={15} />{error}</div>}
    <section className="panel module-card"><div className="panel-heading"><div><div className="eyebrow">Device registry</div><h2>Registered hardware</h2></div><button className="button ghost small" onClick={() => void load}><RefreshCw size={14} /> Refresh</button></div>{devices.length ? devices.map((device) => <div className="device-row" key={device.device_id}><div className="device-icon"><Zap size={15} /></div><div><strong>{device.name}</strong><span>{device.device_id} · {device.last_seen_at ? `Last seen ${new Date(device.last_seen_at).toLocaleString()}` : 'No packets received yet'}</span></div><span className={`status-pill ${device.status === 'online' ? 'within' : 'marginal'}`}>{device.status}</span></div>) : <div className="empty-module"><Zap size={22} className="cyan-icon" /><h2>No registered devices</h2><p>Register your ESP32 here; packets arriving with its device ID will update its last-seen status.</p></div>}</section>
  </>
}
