import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from 'react'
import type { CSSProperties, MouseEvent, ReactNode, TouchEvent } from 'react'
import { Search, X } from 'lucide-react'

const prefersReducedMotion = () =>
  typeof window !== 'undefined' &&
  window.matchMedia?.('(prefers-reduced-motion: reduce)').matches

/* ─── 1. Toggle Squash ────────────────────────────────────────────────── */
export function SquashToggle({
  checked,
  onChange,
  label,
}: {
  checked: boolean
  onChange: (next: boolean) => void
  label: string
}) {
  const [squashing, setSquashing] = useState(false)
  const timerRef = useRef<number | null>(null)

  useEffect(() => () => { if (timerRef.current) window.clearTimeout(timerRef.current) }, [])

  const handleClick = () => {
    setSquashing(true)
    onChange(!checked)
    if (timerRef.current) window.clearTimeout(timerRef.current)
    timerRef.current = window.setTimeout(() => setSquashing(false), 110)
  }

  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      className={`aq-toggle ${checked ? 'on' : ''} ${squashing ? 'is-squashing' : ''}`}
      onClick={handleClick}
    >
      <span className="aq-toggle-knob" />
    </button>
  )
}

/* ─── 2. Hold to Confirm ──────────────────────────────────────────────── */
export function HoldToConfirmButton({
  label,
  holdingLabel = 'Keep holding…',
  onConfirm,
  durationMs = 1200,
  className = 'button danger small',
  disabled = false,
  icon,
}: {
  label: string
  holdingLabel?: string
  onConfirm: () => void
  durationMs?: number
  className?: string
  disabled?: boolean
  icon?: ReactNode
}) {
  const [holding, setHolding] = useState(false)
  const timerRef = useRef<number | null>(null)

  const cancel = useCallback(() => {
    if (timerRef.current) {
      window.clearTimeout(timerRef.current)
      timerRef.current = null
    }
    setHolding(false)
  }, [])

  const start = useCallback(() => {
    if (disabled) return
    setHolding(true)
    timerRef.current = window.setTimeout(() => {
      timerRef.current = null
      setHolding(false)
      onConfirm()
    }, durationMs)
  }, [disabled, durationMs, onConfirm])

  useEffect(() => cancel, [cancel])

  return (
    <button
      type="button"
      disabled={disabled}
      className={`${className} aq-hold-btn ${holding ? 'holding' : ''}`}
      style={{ '--hold-ms': `${durationMs}ms` } as CSSProperties}
      onPointerDown={start}
      onPointerUp={cancel}
      onPointerLeave={cancel}
      onPointerCancel={cancel}
      onKeyDown={(e) => {
        if ((e.key === ' ' || e.key === 'Enter') && !e.repeat) start()
      }}
      onKeyUp={cancel}
      title={`Hold ${(durationMs / 1000).toFixed(1)}s to confirm`}
    >
      <span className="aq-hold-fill" aria-hidden="true" />
      <span className="aq-hold-label">
        {icon}
        {holding ? holdingLabel : label}
      </span>
    </button>
  )
}

/* ─── 3. Magnetic Button ──────────────────────────────────────────────── */
export function MagneticButton({
  children,
  className = 'button primary',
  onClick,
  type = 'button',
  disabled = false,
  strength = 3,
}: {
  children: ReactNode
  className?: string
  onClick?: (e: MouseEvent<HTMLButtonElement>) => void
  type?: 'button' | 'submit' | 'reset'
  disabled?: boolean
  strength?: number
}) {
  const ref = useRef<HTMLButtonElement>(null)
  const innerRef = useRef<HTMLSpanElement>(null)

  const onMove = (e: MouseEvent<HTMLButtonElement>) => {
    if (disabled || prefersReducedMotion() || !ref.current || !innerRef.current) return
    const rect = ref.current.getBoundingClientRect()
    const dx = ((e.clientX - (rect.left + rect.width / 2)) / (rect.width / 2)) * strength
    const dy = ((e.clientY - (rect.top + rect.height / 2)) / (rect.height / 2)) * strength
    ref.current.style.transform = `translate3d(${dx.toFixed(2)}px, ${dy.toFixed(2)}px, 0)`
    innerRef.current.style.transform = `translate3d(${(dx * 0.4).toFixed(2)}px, ${(dy * 0.4).toFixed(2)}px, 0)`
  }

  const reset = () => {
    if (ref.current) ref.current.style.transform = ''
    if (innerRef.current) innerRef.current.style.transform = ''
  }

  return (
    <button
      ref={ref}
      type={type}
      disabled={disabled}
      className={`${className} aq-magnetic`}
      onClick={onClick}
      onMouseMove={onMove}
      onMouseLeave={reset}
    >
      <span ref={innerRef} className="aq-magnetic-inner">{children}</span>
    </button>
  )
}

/* ─── 4. Tap Fill Glide ───────────────────────────────────────────────── */
export function TapFillTabs<T extends string>({
  items,
  value,
  onChange,
  ariaLabel,
}: {
  items: Array<{ value: T; label: string; count?: number; icon?: ReactNode }>
  value: T
  onChange: (next: T) => void
  ariaLabel: string
}) {
  const containerRef = useRef<HTMLDivElement>(null)
  const btnRefs = useRef<Record<string, HTMLButtonElement | null>>({})
  const [thumb, setThumb] = useState<{ left: number; width: number }>({ left: 3, width: 0 })

  const sync = useCallback(() => {
    const activeEl = btnRefs.current[value]
    const parent = containerRef.current
    if (!activeEl || !parent) return
    setThumb({ left: activeEl.offsetLeft, width: activeEl.offsetWidth })
  }, [value])

  useLayoutEffect(() => { sync() }, [sync, items])
  useEffect(() => {
    window.addEventListener('resize', sync)
    return () => window.removeEventListener('resize', sync)
  }, [sync])

  return (
    <div ref={containerRef} className="aq-tabs" role="tablist" aria-label={ariaLabel}>
      {thumb.width > 0 && (
        <span
          className="aq-tabs-thumb"
          aria-hidden="true"
          style={{ width: `${thumb.width}px`, transform: `translateX(${thumb.left}px)` }}
        />
      )}
      {items.map((item) => {
        const active = item.value === value
        return (
          <button
            key={item.value}
            ref={(el) => { btnRefs.current[item.value] = el }}
            type="button"
            role="tab"
            aria-selected={active}
            className={`aq-tab-btn ${active ? 'active' : ''}`}
            onClick={() => onChange(item.value)}
          >
            {item.icon}
            {item.label}
            {typeof item.count === 'number' && item.count > 0 && (
              <span className="aq-tab-count">{item.count}</span>
            )}
          </button>
        )
      })}
    </div>
  )
}

/* ─── 5. Skeleton Block ───────────────────────────────────────────────── */
export function SkeletonBlock({
  height = 18,
  width = '100%',
  radius = 6,
}: {
  height?: number
  width?: number | string
  radius?: number
}) {
  return (
    <span
      className="aq-skeleton"
      aria-hidden="true"
      style={{ height, width, borderRadius: radius }}
    />
  )
}

/* ─── 6. Button to Progress ───────────────────────────────────────────── */
export type ProgressBtnState = 'idle' | 'loading' | 'done'
export function ProgressButton({
  state,
  progress,
  label,
  loadingLabel = 'Working…',
  doneLabel = 'Done',
  onClick,
  type = 'button',
  className = 'button primary',
  disabled = false,
  icon,
}: {
  state: ProgressBtnState
  progress?: number | null
  label: string
  loadingLabel?: string
  doneLabel?: string
  onClick?: () => void
  type?: 'button' | 'submit'
  className?: string
  disabled?: boolean
  icon?: ReactNode
}) {
  const determinate = typeof progress === 'number' && progress >= 0 && progress <= 100
  return (
    <button
      type={type}
      disabled={disabled || state === 'loading'}
      onClick={onClick}
      className={`${className} aq-progress-btn ${state === 'loading' && !determinate ? 'is-indeterminate' : ''}`}
    >
      {state === 'loading' && (
        <span
          className="aq-progress-bar"
          aria-hidden="true"
          style={determinate ? { transform: `scaleX(${Math.max(0.04, progress / 100)})` } : undefined}
        />
      )}
      <span className="aq-hold-label">
        {state === 'done' ? <CheckmarkDraw size={14} /> : icon}
        {state === 'loading'
          ? determinate
            ? `${loadingLabel} ${Math.round(progress)}%`
            : loadingLabel
          : state === 'done'
            ? doneLabel
            : label}
      </span>
    </button>
  )
}

/* ─── 7. Origin Aware Menu wrapper ────────────────────────────────────── */
export function OriginMenu({
  origin = 'top right',
  className = '',
  children,
}: {
  origin?: string
  className?: string
  children: ReactNode
}) {
  return (
    <div className={`aq-origin-menu ${className}`} style={{ transformOrigin: origin }}>
      {children}
    </div>
  )
}

/* ─── 8. Search Expand (Command Jump) ─────────────────────────────────── */
export function ExpandingSearch({
  entries,
  onSelect,
}: {
  entries: Array<{ id: string; label: string; group: string }>
  onSelect: (id: string) => void
}) {
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState('')
  const inputRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault()
        setOpen(true)
        window.setTimeout(() => inputRef.current?.focus(), 40)
      } else if (e.key === 'Escape' && open) {
        setOpen(false)
        setQuery('')
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open])

  const trimmed = query.trim().toLowerCase()
  const matches = trimmed
    ? entries.filter(
        (item) =>
          item.label.toLowerCase().includes(trimmed) ||
          item.group.toLowerCase().includes(trimmed),
      ).slice(0, 6)
    : entries.slice(0, 5)

  return (
    <div className="aq-search-wrap">
      <div className={`aq-search-box ${open ? 'open' : ''}`}>
        <button
          type="button"
          className="icon-button"
          aria-label="Quick search (Cmd+K)"
          onClick={() => {
            const next = !open
            setOpen(next)
            if (next) window.setTimeout(() => inputRef.current?.focus(), 50)
            else setQuery('')
          }}
        >
          <Search size={16} />
        </button>
        {open && (
          <>
            <input
              ref={inputRef}
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Jump to view or station…"
              aria-label="Jump to view or station"
            />
            <button
              type="button"
              className="icon-button"
              aria-label="Close search"
              onClick={() => { setOpen(false); setQuery('') }}
              style={{ width: 22, height: 22 }}
            >
              <X size={13} />
            </button>
          </>
        )}
      </div>
      {open && (
        <OriginMenu origin="top right" className="aq-search-results">
          {matches.length === 0 ? (
            <div style={{ padding: '10px 12px', fontSize: 12, color: 'var(--muted)' }}>
              No matching views
            </div>
          ) : (
            matches.map((entry) => (
              <button
                key={`${entry.group}-${entry.id}`}
                type="button"
                onClick={() => {
                  onSelect(entry.id)
                  setOpen(false)
                  setQuery('')
                }}
              >
                <span>{entry.label}</span>
                <span className="eyebrow">{entry.group}</span>
              </button>
            ))
          )}
        </OriginMenu>
      )}
    </div>
  )
}

/* ─── 9. Velocity Tilt (capped ±2.5deg, no glare) ─────────────────────── */
export function TiltCard({
  children,
  className = '',
  maxDeg = 2.5,
}: {
  children: ReactNode
  className?: string
  maxDeg?: number
}) {
  const ref = useRef<HTMLDivElement>(null)
  const onMove = (e: MouseEvent<HTMLDivElement>) => {
    if (prefersReducedMotion() || !ref.current) return
    const rect = ref.current.getBoundingClientRect()
    const px = (e.clientX - rect.left) / rect.width - 0.5
    const py = (e.clientY - rect.top) / rect.height - 0.5
    ref.current.style.transform = `perspective(900px) rotateX(${(-py * maxDeg * 2).toFixed(2)}deg) rotateY(${(px * maxDeg * 2).toFixed(2)}deg)`
  }
  const onLeave = () => {
    if (ref.current) ref.current.style.transform = ''
  }
  return (
    <div ref={ref} className={`aq-tilt ${className}`} onMouseMove={onMove} onMouseLeave={onLeave}>
      {children}
    </div>
  )
}

/* ─── 10. Dark Mode Wipe (View Transitions API + graceful fallback) ──── */
export function toggleThemeWithWipe(
  nextTheme: 'light' | 'dark',
  apply: (theme: 'light' | 'dark') => void,
  event?: MouseEvent<HTMLElement>,
) {
  const root = document.documentElement
  const x = event ? event.clientX : window.innerWidth / 2
  const y = event ? event.clientY : window.innerHeight / 2
  const radius = Math.hypot(Math.max(x, window.innerWidth - x), Math.max(y, window.innerHeight - y))
  root.style.setProperty('--wipe-x', `${x}px`)
  root.style.setProperty('--wipe-y', `${y}px`)
  root.style.setProperty('--wipe-r', `${radius}px`)

  const doc = document as Document & {
    startViewTransition?: (cb: () => void) => void
  }
  if (!prefersReducedMotion() && typeof doc.startViewTransition === 'function') {
    doc.startViewTransition(() => {
      root.dataset.theme = nextTheme
      apply(nextTheme)
    })
  } else {
    root.dataset.theme = nextTheme
    apply(nextTheme)
  }
}

/* ─── 11. Toast Stack ─────────────────────────────────────────────────── */
type ToastTone = 'success' | 'error' | 'info'
type ToastItem = {
  id: number
  message: string
  tone: ToastTone
  duration: number
  actionLabel?: string
  onAction?: () => void
}
const ToastCtx = createContext<{
  pushToast: (
    message: string,
    tone?: ToastTone,
    options?: { duration?: number; actionLabel?: string; onAction?: () => void },
  ) => void
} | null>(null)

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<ToastItem[]>([])
  const seqRef = useRef(0)

  const dismiss = useCallback((id: number) => {
    setToasts((prev) => prev.filter((item) => item.id !== id))
  }, [])

  const pushToast = useCallback(
    (
      message: string,
      tone: ToastTone = 'info',
      options?: { duration?: number; actionLabel?: string; onAction?: () => void },
    ) => {
      const id = ++seqRef.current
      const duration = options?.duration ?? 4000
      setToasts((prev) => [
        { id, message, tone, duration, actionLabel: options?.actionLabel, onAction: options?.onAction },
        ...prev,
      ].slice(0, 3))
      window.setTimeout(() => dismiss(id), duration)
    },
    [dismiss],
  )

  return (
    <ToastCtx.Provider value={{ pushToast }}>
      {children}
      <div className="aq-toast-stack" role="status" aria-live="polite">
        {toasts.map((toast, idx) => (
          <div
            key={toast.id}
            data-depth={idx}
            className={`aq-toast ${toast.tone}`}
            style={{ '--toast-ms': `${toast.duration}ms` } as CSSProperties}
          >
            <span className="aq-toast-msg">{toast.message}</span>
            {toast.actionLabel && toast.onAction && (
              <button
                type="button"
                className="text-button"
                style={{ color: '#e9e4d8', textDecorationColor: 'rgba(233,228,216,0.4)' }}
                onClick={() => {
                  toast.onAction?.()
                  dismiss(toast.id)
                }}
              >
                {toast.actionLabel}
              </button>
            )}
            <button
              type="button"
              className="icon-button"
              aria-label="Dismiss notification"
              style={{ width: 22, height: 22, color: '#a8a8a8' }}
              onClick={() => dismiss(toast.id)}
            >
              <X size={13} />
            </button>
            <span className="aq-toast-timer" aria-hidden="true" />
          </div>
        ))}
      </div>
    </ToastCtx.Provider>
  )
}

export function useToast() {
  const ctx = useContext(ToastCtx)
  if (!ctx) {
    return {
      pushToast: (_message: string, _tone?: ToastTone) => undefined,
    }
  }
  return ctx
}

/* ─── 12. Number Odometer ─────────────────────────────────────────────── */
export function Odometer({ value }: { value: string }) {
  const chars = value.split('')
  return (
    <span className="aq-odometer" aria-label={value}>
      {chars.map((char, idx) => {
        if (!/^\d$/.test(char)) {
          return <span key={`s-${idx}`}>{char}</span>
        }
        const digit = Number(char)
        return (
          <span key={`d-${idx}`} className="aq-odo-slot" aria-hidden="true">
            <span
              className="aq-odo-reel"
              style={{ transform: `translateY(${-digit * 1.05}em)` }}
            >
              {[0, 1, 2, 3, 4, 5, 6, 7, 8, 9].map((n) => (
                <span key={n}>{n}</span>
              ))}
            </span>
          </span>
        )
      })}
    </span>
  )
}

/* ─── 13. Swipe Actions (touch mobile rows) ───────────────────────────── */
export function SwipeRow({
  children,
  leftLabel,
  rightLabel,
  onSwipeRight,
  onSwipeLeft,
}: {
  children: ReactNode
  leftLabel?: string
  rightLabel?: string
  onSwipeRight?: () => void
  onSwipeLeft?: () => void
}) {
  const startXRef = useRef<number | null>(null)
  const [dx, setDx] = useState(0)
  const [swiping, setSwiping] = useState(false)

  const onTouchStart = (e: TouchEvent<HTMLDivElement>) => {
    startXRef.current = e.touches[0].clientX
    setSwiping(true)
  }
  const onTouchMove = (e: TouchEvent<HTMLDivElement>) => {
    if (startXRef.current == null) return
    const delta = e.touches[0].clientX - startXRef.current
    const limited = Math.max(onSwipeLeft ? -96 : 0, Math.min(onSwipeRight ? 96 : 0, delta))
    setDx(limited)
  }
  const onTouchEnd = () => {
    if (dx > 66 && onSwipeRight) onSwipeRight()
    else if (dx < -66 && onSwipeLeft) onSwipeLeft()
    setDx(0)
    setSwiping(false)
    startXRef.current = null
  }

  return (
    <div className="aq-swipe-container">
      <div className="aq-swipe-bg" aria-hidden="true">
        <span className="aq-swipe-bg-left">{dx > 14 ? leftLabel : ''}</span>
        <span className="aq-swipe-bg-right">{dx < -14 ? rightLabel : ''}</span>
      </div>
      <div
        className={`aq-swipe-fg ${swiping ? 'swiping' : ''}`}
        style={dx !== 0 ? { transform: `translateX(${dx}px)` } : undefined}
        onTouchStart={onTouchStart}
        onTouchMove={onTouchMove}
        onTouchEnd={onTouchEnd}
      >
        {children}
      </div>
    </div>
  )
}

/* ─── 14. Text Decode (mono only, single fast pass ≤260ms) ────────────── */
const GLYPHS = '0123456789ABCDEF'
export function TextDecode({ text, className = '' }: { text: string; className?: string }) {
  const [rendered, setRendered] = useState(text)
  useEffect(() => {
    if (prefersReducedMotion()) {
      setRendered(text)
      return
    }
    let frame = 0
    const total = 8
    const id = window.setInterval(() => {
      frame += 1
      if (frame >= total) {
        setRendered(text)
        window.clearInterval(id)
        return
      }
      const locked = Math.floor((frame / total) * text.length)
      const next = text
        .split('')
        .map((ch, idx) =>
          idx < locked || ch === ' ' || ch === '.' || ch === '-' || ch === ','
            ? ch
            : GLYPHS[Math.floor(Math.random() * GLYPHS.length)],
        )
        .join('')
      setRendered(next)
    }, 30)
    return () => window.clearInterval(id)
  }, [text])

  return <span className={`aq-decode ${className}`}>{rendered}</span>
}

/* ─── 15. Checkmark Draw ──────────────────────────────────────────────── */
export function CheckmarkDraw({ size = 16, className = '' }: { size?: number; className?: string }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 20 20"
      fill="none"
      className={`aq-check-svg ${className}`}
      aria-hidden="true"
    >
      <path
        className="aq-check-path"
        d="M4.5 10.5L8.2 14.2L15.8 6.5"
        stroke="currentColor"
        strokeWidth="2.1"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  )
}

/* ─── 18. Delete Collapse ─────────────────────────────────────────────── */
export function CollapseRow({
  collapsed,
  children,
}: {
  collapsed: boolean
  children: ReactNode
}) {
  return (
    <div className={`aq-collapse ${collapsed ? 'collapsed' : ''}`}>
      <div>{children}</div>
    </div>
  )
}

