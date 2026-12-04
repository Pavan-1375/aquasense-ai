import type { ComponentType, ReactNode } from 'react'
import type { Account, LiveLocation, SelectedStation } from '../types/domain'
type HeaderProps = { eyebrow: string; title: string; description: string; action?: ReactNode }
type MapPrimitiveProps = { location: LiveLocation | null; geoStatus: 'idle' | 'requesting' | 'granted' | 'denied'; onRequest: () => void; onSelectLocation: (location: LiveLocation) => void; onSelectStation?: (station: SelectedStation) => void; accounts: Account[] }

type MapPageProps = { location: LiveLocation | null; geoStatus: MapPrimitiveProps['geoStatus']; requestLocation: () => void; onSelectLocation: (location: LiveLocation) => void; onSelectStation?: (station: SelectedStation) => void; accounts: Account[] }
export default function MapPage({ location, geoStatus, requestLocation, onSelectLocation, onSelectStation, accounts, PageHeader, LiveMap }: MapPageProps & { PageHeader: ComponentType<HeaderProps>; LiveMap: ComponentType<MapPrimitiveProps> }) { return <><PageHeader eyebrow="Map · locations" title="Map and locations" description="Search a place, select a test area, and review shared monitoring locations." /><section className="panel module-map-panel"><LiveMap location={location} geoStatus={geoStatus} onRequest={requestLocation} onSelectLocation={onSelectLocation} onSelectStation={onSelectStation} accounts={accounts} /></section></> }

