import type { Account, HistoricalGroundwaterRow, LiveLocation, Role } from "../types/domain";
import { formatApiDetail } from "../utils";

// Production is pinned to the deployed Render API. A stale Vercel environment
// variable (for example an expired ngrok tunnel) must not break the app.
export const backendUrl = import.meta.env.PROD
  ? "https://aquasense-api-demo.onrender.com"
  : (import.meta.env.VITE_API_URL ?? "http://127.0.0.1:8000");
let csrfToken: string | null = null;

export async function loadHistoricalGroundwater(): Promise<HistoricalGroundwaterRow[]> {
  const response = await fetch("/data/groundwater_required_columns.csv");
  if (!response.ok) throw new Error("Historical dataset unavailable");
  const lines = (await response.text()).trim().split(/\r?\n/).slice(1);
  return lines.map((line) => {
    const parts = line.split(",").map((value) => value.replace(/^"|"$/g, ""));
    return { station_name: parts[0], state: parts[1], district: parts[2], latitude: Number(parts[3]), longitude: Number(parts[4]), measured_at: parts[5], groundwater_level_m: Number(parts[6]), source_period: parts[7] };
  }).filter((row) => row.station_name && Number.isFinite(row.latitude) && Number.isFinite(row.longitude) && Number.isFinite(row.groundwater_level_m));
}

export async function backendAuth(endpoint: 'signup' | 'signin', payload: Record<string, string>) {
  const headers = new Headers({ 'Content-Type': 'application/json' })
  const response = await fetch(`${backendUrl}/api/auth/${endpoint}`, { method: 'POST', headers, body: JSON.stringify(payload), credentials: 'include' })
  const data = await response.json().catch(() => ({})) as { user?: { id: string; name: string; email: string; role: Role; mobile_number?: string; email_verified?: boolean; mobile_verified?: boolean; reminder_consent?: boolean; preferred_reminder_channel?: 'email' | 'sms' | 'both'; timezone?: string }; csrf_token?: string; detail?: string }
  csrfToken = data.csrf_token ?? csrfToken
  const cookieCsrf = document.cookie.split('; ').find((item) => item.startsWith('aquasense_csrf='))?.split('=')[1]
  const requestCsrf = cookieCsrf ? decodeURIComponent(cookieCsrf) : csrfToken
  if (requestCsrf) headers.set('X-CSRF-Token', requestCsrf)
  if (!response.ok) throw new Error(formatApiDetail(data.detail, `Backend ${endpoint} failed`))
  const user = data.user
  if (!user) throw new Error('Backend returned an incomplete authentication response')
  return { user }
}

export async function apiFetch<T>(path: string, options: RequestInit = {}): Promise<T> {
  const headers = new Headers(options.headers)
  if (!(options.body instanceof FormData) && !headers.has('Content-Type')) headers.set('Content-Type', 'application/json')
  const cookieCsrf = document.cookie.split('; ').find((item) => item.startsWith('aquasense_csrf='))?.split('=')[1]
  const requestCsrf = csrfToken ?? (cookieCsrf ? decodeURIComponent(cookieCsrf) : null)
  if (requestCsrf) headers.set('X-CSRF-Token', requestCsrf)
  const response = await fetch(`${backendUrl}${path}`, { ...options, headers, credentials: 'include' })
  const data = await response.json().catch(() => ({})) as T & { detail?: string }
  if (!response.ok) throw new Error(formatApiDetail(data.detail, `Request failed (${response.status})`))
  return data
}

export function accountFromBackend(user: { id: string; name: string; email: string; role: Role; mobile_number?: string | null; email_verified?: boolean; mobile_verified?: boolean; reminder_consent?: boolean; preferred_reminder_channel?: 'email' | 'sms' | 'both'; timezone?: string }): Account {
  return {
    id: user.id,
    name: user.name,
    email: user.email,
    mobileNumber: user.mobile_number ?? undefined,
    emailVerified: user.email_verified,
    mobileVerified: user.mobile_verified,
    reminderConsent: user.reminder_consent,
    preferredReminderChannel: user.preferred_reminder_channel,
    timezone: user.timezone,
    role: user.role,
    lastLocation: null,
  }
}

export function syncLocationToBackend(location: LiveLocation) {
  return apiFetch('/api/location/sync', {
    method: 'POST',
    body: JSON.stringify({ latitude: location.latitude, longitude: location.longitude, accuracy: location.accuracy, updated_at: location.updatedAt, label: location.place?.label, country: location.place?.country, state: location.place?.state, district: location.place?.district }),
  })
}

