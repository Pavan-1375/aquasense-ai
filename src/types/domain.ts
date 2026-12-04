import type { ComponentType } from "react";

export type Page = 'overview' | 'live' | 'quality' | 'level' | 'advisor' | 'history' | 'devices' | 'alerts' | 'map' | 'reports' | 'education' | 'settings' | 'help' | 'profile' | 'admin' | 'submit' | 'submissions' | 'notifications' | 'privacy' | 'terms'
export type Status = 'within' | 'marginal' | 'exceeds'
export type Theme = 'dark' | 'light'
export type Role = 'admin' | 'user'
export type AuthMode = 'signin' | 'signup' | 'forgot'

export type LocationContext = {
  label: string
  country?: string
  state?: string
  district?: string
  city?: string
  postcode?: string
}

export type LiveLocation = {
  latitude: number
  longitude: number
  accuracy: number
  updatedAt: string
  place?: LocationContext
}

export type LocationSearchResult = {
  place_id: number | string
  display_name: string
  lat: string
  lon: string
  address?: Record<string, string>
}

export type HistoricalGroundwaterRow = { station_name: string; state: string; district: string; latitude: number; longitude: number; measured_at: string; groundwater_level_m: number; source_period: string }
export type SelectedStation = { station_name: string; state: string; district: string; latitude: number; longitude: number }

export async function loadHistoricalGroundwater(): Promise<HistoricalGroundwaterRow[]> {
  const response = await fetch('/data/groundwater_required_columns.csv')
  if (!response.ok) throw new Error('Historical dataset unavailable')
  const lines = (await response.text()).trim().split(/\r?\n/).slice(1)
  return lines.map((line) => {
    const parts = line.split(',').map((value) => value.replace(/^"|"$/g, ''))
    return { station_name: parts[0], state: parts[1], district: parts[2], latitude: Number(parts[3]), longitude: Number(parts[4]), measured_at: parts[5], groundwater_level_m: Number(parts[6]), source_period: parts[7] }
  }).filter((row) => row.station_name && Number.isFinite(row.latitude) && Number.isFinite(row.longitude) && Number.isFinite(row.groundwater_level_m))
}

export type Account = {
  id: string
  name: string
  email: string
  mobileNumber?: string
  emailVerified?: boolean
  mobileVerified?: boolean
  reminderConsent?: boolean
  preferredReminderChannel?: 'email' | 'sms' | 'both'
  timezone?: string
  role: Role
  lastLocation: LiveLocation | null
}

export type QualityUpdate = {
  id: string
  userName: string
  role: Role
  values: Record<string, number>
  location: LiveLocation | null
  createdAt: string
  status: 'pending' | 'reviewed'
}

export type DashboardSnapshot = {
  status: string
  measurement_count: number
  station_count: number
  device_count: number
  online_devices: number
  latest_measurement?: { timestamp?: string; source?: string; quality_status?: string; water_level_percent?: number | null; water_depth_cm?: number | null } | null
  latest_quality?: { measured_at?: string; classification?: string | null; wqi?: number | null; data_quality?: string } | null
  forecast?: { model_name?: string; model_version?: string; predicted_level_percent?: number; lower_percent?: number; upper_percent?: number; risk?: string; horizon_days?: number; confidence?: number | null; note?: string } | null
}

export type ParameterConfig = {
  key: string
  name: string
  short: string
  unit: string
  precision: number
  min: number
  max: number
  standard: { good: number; warn: number; direction: 'high' | 'low' | 'range'; lower?: number; upper?: number }
  color: string
  icon: ComponentType<{ size?: number; strokeWidth?: number }>
}

