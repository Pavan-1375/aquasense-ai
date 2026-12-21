import { Odometer } from './motion'

export function WqiBandBar({ score, verdict }: { score: number; verdict: string }) {
  const clamped = Math.max(0, Math.min(100, score))
  const tone = clamped <= 25 ? 'good' : clamped <= 50 ? 'amber' : 'exceeds'
  return <div className="wqi-summary"><div className="wqi-hero"><div className="wqi-score-wrap"><span className="wqi-score"><Odometer value={String(Math.round(clamped))} /></span><span className="wqi-scale">/ 100</span></div><span className={`quality-badge ${tone}`}>{verdict}</span></div><div className="wqi-band-wrap"><div className="wqi-band-track" role="img" aria-label={`Screening score ${clamped.toFixed(0)} out of 100`}><span className="wqi-band-seg b1" /><span className="wqi-band-seg b2" /><span className="wqi-band-seg b3" /><span className="wqi-band-seg b4" /><span className="wqi-band-seg b5" /><span className="wqi-marker" style={{ left: `${clamped}%` }} /></div><div className="wqi-band-labels"><span>0</span><span>Good</span><span>Marginal</span><span>Poor</span><span>100</span></div></div></div>
}
