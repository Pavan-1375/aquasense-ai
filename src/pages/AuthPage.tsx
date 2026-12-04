import { useState } from 'react'
import { LogIn, MapPinned, Play, ShieldCheck, UserPlus, Users, Waves, Droplets } from 'lucide-react'
import { accountFromBackend, backendAuth } from '../api/client'
import type { Account } from '../types/domain'

type AuthPageProps = { accounts: Account[]; onAuthenticated: (account: Account) => void }

export default function AuthPage({ accounts, onAuthenticated }: AuthPageProps) {
  const [mode, setMode] = useState<'signin' | 'signup'>('signin')
  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [mobile, setMobile] = useState('')
  const [password, setPassword] = useState('')
  const [confirmation, setConfirmation] = useState('')
  const [error, setError] = useState('')
  const submit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault(); setError(''); const normalizedEmail = email.trim().toLowerCase()
    if (!normalizedEmail || !password) { setError('Enter your email and password to continue.'); return }
    if (mode === 'signup') {
      if (!name.trim() || password.length < 8 || password !== confirmation) { setError('Enter a name and matching passwords with at least 8 characters.'); return }
      if (accounts.some((account) => account.email === normalizedEmail)) { setError('An account with this email already exists.'); return }
    }
    try {
      const result = await backendAuth(mode, mode === 'signup' ? { name: name.trim(), email: normalizedEmail, mobile_number: mobile.trim(), password, password_confirmation: confirmation, reminder_consent: 'false', preferred_reminder_channel: 'email', timezone: Intl.DateTimeFormat().resolvedOptions().timeZone || 'Asia/Kolkata' } : { email: normalizedEmail, password })
      onAuthenticated({ ...accountFromBackend(result.user), lastLocation: null })
    } catch (cause) { setError(cause instanceof TypeError ? 'Backend is unavailable. Start FastAPI before signing in.' : cause instanceof Error ? cause.message : 'Unable to authenticate.') }
  }
  const demo = () => onAuthenticated({ id: 'demo-admin', name: 'Presentation Admin', email: 'demo@aquasense.local', mobileNumber: '+910000000000', emailVerified: true, mobileVerified: true, reminderConsent: false, preferredReminderChannel: 'email', timezone: 'Asia/Kolkata', role: 'admin', lastLocation: null })
  return <main className="auth-shell"><section className="auth-hero"><div className="brand-mark large"><Waves size={19} /></div><div className="eyebrow">Aquasense ai · water intelligence</div><h1>Evidence for every<br /><span>water decision.</span></h1><p>Field-ready monitoring for groundwater teams. Submit validated observations, retain the original record, and keep review boundaries clear.</p><div className="auth-feature-row"><span><MapPinned size={15} />Site-aware submissions</span><span><ShieldCheck size={15} />Auditable review</span><span><Users size={15} />Team permissions</span></div></section><section className="auth-card"><div className="auth-card-header"><div><div className="eyebrow">{mode === 'signin' ? 'RETURNING OPERATOR' : 'NEW OPERATOR'}</div><h2>{mode === 'signin' ? 'Sign in to AquaSense AI' : 'Create your AquaSense account'}</h2></div><div className="auth-logo-badge"><Droplets size={17} /></div></div><p className="auth-subtitle">{mode === 'signin' ? 'Use your account to open the monitoring workspace.' : 'Create an account with verified contact details for weekly reminders.'}</p><form className="auth-form" onSubmit={submit}>{mode === 'signup' && <><label>Full name<input className="auth-input" value={name} onChange={(event) => setName(event.target.value)} /></label><label>Mobile number<input className="auth-input" type="tel" value={mobile} onChange={(event) => setMobile(event.target.value)} /></label></>}<label>Email address<input className="auth-input" type="email" value={email} onChange={(event) => setEmail(event.target.value)} /></label><label>Password<input className="auth-input" type="password" value={password} onChange={(event) => setPassword(event.target.value)} /></label>{mode === 'signup' && <label>Confirm password<input className="auth-input" type="password" value={confirmation} onChange={(event) => setConfirmation(event.target.value)} /></label>}{error && <p className="auth-error" role="alert">{error}</p>}<button className="auth-submit" type="submit">{mode === 'signin' ? <><LogIn size={16} /> Sign in</> : <><UserPlus size={16} /> Create account</>}</button></form>{mode === 'signin' && <button className="button ghost demo-access" type="button" onClick={demo}><Play size={15} /> Open presentation demo</button>}<div className="auth-divider"><span>{mode === 'signin' ? 'New to the workspace?' : 'Already have an account?'}</span><button className="auth-toggle" onClick={() => { setMode(mode === 'signin' ? 'signup' : 'signin'); setError('') }}>{mode === 'signin' ? 'Create an account' : 'Sign in instead'}</button></div><p className="auth-note"><ShieldCheck size={14} /> Demo mode is clearly labelled and uses no real account or backend data.</p></section></main>
}
