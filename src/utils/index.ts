import type { LiveLocation, LocationContext, ParameterConfig, Status } from "../types/domain";

export const storageKey = (key: string) => `hydroinsight:${key}`

export function formatApiDetail(detail: unknown, fallback: string): string {
  if (typeof detail === 'string' && detail.trim()) return detail
  if (Array.isArray(detail)) {
    const messages = detail.map((item) => {
      if (typeof item === 'string') return item
      if (item && typeof item === 'object') {
        const record = item as { msg?: unknown; loc?: unknown }
        const location = Array.isArray(record.loc) ? record.loc.filter(Boolean).join('.') : ''
        return `${location ? `${location}: ` : ''}${typeof record.msg === 'string' ? record.msg : JSON.stringify(item)}`
      }
      return String(item)
    }).filter(Boolean)
    if (messages.length) return messages.join(' ')
  }
  if (detail && typeof detail === 'object') return JSON.stringify(detail)
  return fallback
}

export function readStorage<T>(key: string, fallback: T): T {
  try {
    const stored = window.localStorage.getItem(storageKey(key))
    return stored ? JSON.parse(stored) as T : fallback
  } catch {
    return fallback
  }
}

export function writeStorage(key: string, value: unknown) {
  try {
    window.localStorage.setItem(storageKey(key), JSON.stringify(value))
  } catch {
    return
  }
}

export function formatCoordinates(location: LiveLocation | null) {
  if (!location) return 'Location not set'
  return `${location.latitude.toFixed(5)}, ${location.longitude.toFixed(5)}`
}

export function locationContextFromAddress(address: Record<string, string> = {}, label = ''): LocationContext {
  return {
    label: label || [address.city || address.town || address.village || address.municipality || address.suburb, address.state, address.country].filter(Boolean).join(', ') || 'Selected map location',
    country: address.country,
    state: address.state || address.province || address.region,
    district: address.state_district || address.district || address.county,
    city: address.city || address.town || address.village || address.municipality || address.suburb,
    postcode: address.postcode,
  }
}

export function mapEmbedUrl(location: LiveLocation | null) {
  if (!location) return ''
  const delta = 0.025
  const west = location.longitude - delta
  const east = location.longitude + delta
  const south = location.latitude - delta
  const north = location.latitude + delta
  return `https://www.openstreetmap.org/export/embed.html?bbox=${west}%2C${south}%2C${east}%2C${north}&layer=mapnik&marker=${location.latitude}%2C${location.longitude}`
}

export function formatValue(value: number, config: ParameterConfig) {
  return value.toFixed(config.precision)
}

export function getStatus(value: number, config: ParameterConfig): Status {
  if (config.standard.direction === 'range') {
    const lower = config.standard.lower ?? config.min
    const upper = config.standard.upper ?? config.max
    if (value >= lower && value <= upper) return 'within'
    if (value >= lower - 1 && value <= upper + 1) return 'marginal'
    return 'exceeds'
  }
  if (config.standard.direction === 'high') {
    return value <= config.standard.good ? 'within' : value <= config.standard.warn ? 'marginal' : 'exceeds'
  }
  return value >= config.standard.good ? 'within' : value >= config.standard.warn ? 'marginal' : 'exceeds'
}

export function classFromValues(values: Record<string, number>) {
  const pH = values.pH
  const pHIndex = 100 * Math.max(0, Math.max(6.5 - pH, pH - 8.5)) / 2
  const indices = [
    Math.max(0, pHIndex),
    100 * Math.abs(values.TDS_mg_L) / 500,
    100 * Math.abs(values.turbidity_ntu) / 5,
    100 * Math.abs(values.temperature_c - 25) / 15,
  ]
  const weights = [0.25, 0.25, 0.25, 0.25]
  const wqi = indices.reduce((total, index, position) => total + index * weights[position], 0) / weights.reduce((total, weight) => total + weight, 0)
  const label = wqi <= 25 ? 'Excellent' : wqi <= 50 ? 'Good' : wqi <= 75 ? 'Poor' : wqi <= 100 ? 'Very poor' : 'Unsuitable'
  // This client-side preview applies the documented screening formula, but it
  // is not a calibrated probability estimate from the trained artifact.
  return { label, confidence: null }
}

