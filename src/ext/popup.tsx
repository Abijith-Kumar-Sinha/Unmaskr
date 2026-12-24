/// <reference types="chrome" />
import { useEffect, useMemo, useRef, useState } from 'react'
import { createRoot } from 'react-dom/client'
// Verdicts come from the background service worker (one copy of the engine).
import type { Verdict } from '../algorithms/scoring'
import type { MLVerdict } from '../algorithms/mlScore'
import type { EditOp } from '../algorithms/editDistance'
import { trustedCount, getStats, getRecent, getEnabled, setEnabled, getScoreMode, setScoreMode, getAllow, addAllow, removeAllow, type ScoreMode, type Threat } from './storage'
import { LETTERS } from './letters'
import { STAGE_CSS, brandLabel, reason, segments, unmask, type Screen } from './unmask'
import './popup.css'

const RED = '#ff6b81'
const BLUE = '#6d9bff'

function Popup() {
  const [tabHost, setTabHost] = useState<string | null>(null)
  const [learned, setLearned] = useState(0)
  const [stats, setStats] = useState({ scanned: 0, blocked: 0 })
  const [recent, setRecent] = useState<Threat[]>([])
  const [manual, setManual] = useState('')
  const [override, setOverride] = useState<string | null>(null)
  const [enabled, setEnabledState] = useState(true)
  const [mode, setMode] = useState<ScoreMode>('rules')
  const [allow, setAllow] = useState<string[]>([])
  const [ready, setReady] = useState(false)

  useEffect(() => {
    ;(async () => {
      setEnabledState(await getEnabled())
      setMode(await getScoreMode())
      setAllow(await getAllow())
      try {
        const [tab] = await chrome.tabs.query({ active: true, currentWindow: true })
        if (tab?.url) {
          const u = new URL(tab.url)
          if (u.protocol === 'http:' || u.protocol === 'https:') setTabHost(u.hostname)
        }
      } catch {
        /* ignore */
      }
      setReady(true)
      setLearned(await trustedCount())
      setStats(await getStats())
      setRecent(await getRecent())
    })()
  }, [])

  const target = override ?? tabHost
  const allowSet = useMemo(() => new Set(allow), [allow])
  const [verdict, setVerdict] = useState<Verdict | null>(null)
  const [official, setOfficial] = useState<string | null>(null)
  const [mlVerdict, setMlVerdict] = useState<MLVerdict | null>(null)
  useEffect(() => {
    let live = true
    if (!target) return
    const items = [{ op: 'analyze', input: target }, { op: 'official', input: target }, ...(mode === 'ml' ? [{ op: 'ml', input: target }] : [])]
    chrome.runtime
      .sendMessage({ type: 'pg-engine', items })
      .then((r: unknown[] | undefined) => {
        if (!live) return
        setVerdict((r?.[0] as Verdict) ?? null)
        setOfficial((r?.[1] as string) ?? null)
        setMlVerdict(mode === 'ml' ? ((r?.[2] as MLVerdict) ?? null) : null)
      })
      .catch(() => {})
    return () => {
      live = false
    }
  }, [target, mode, allow])

  const report = async (registrable: string, safe: boolean) => {
    await (safe ? addAllow : removeAllow)(registrable)
    setAllow(await getAllow())
  }
  const toggle = async () => {
    const next = !enabled
    setEnabledState(next)
    await setEnabled(next)
  }
  const switchMode = async (m: ScoreMode) => {
    setMode(m)
    await setScoreMode(m)
  }

  const v = target ? verdict : null
  const allowed = !!v && allowSet.has(v.registrable)
  return (
    <div>
      <header className="hd">
        <span className="name">Unmaskr</span>
        <span className="state">{enabled ? 'On' : 'Paused'}</span>
        <button className="switch" role="switch" aria-checked={enabled} aria-label="Protection" onClick={toggle} />
      </header>

      {!enabled && <p className="paused">Paused. Websites are not being checked.</p>}

      {v ? <Stage v={v} official={official} allowed={allowed} /> : ready && !target ? (
        <div className="empty">
          <h1>No website open here</h1>
          <p>Open a website to check it, or paste a link below.</p>
        </div>
      ) : <div className="empty" />}

      {v && (v.level !== 'safe' || allowed) && (
        <div className="fp">
          {/* A disguised domain can't be allowlisted (one mis-click must not
              whitelist pаypal.com forever). An old entry can still be undone. */}
          {allowed ? <><span>You marked this site as safe.</span><button className="link" onClick={() => report(v.registrable, false)}>Undo</button></>
            : v.homoglyphs.length > 0 ? <span>It uses disguised letters, so it can’t be marked safe.</span>
              : v.registrable ? <><span>Sure this site is fine?</span><button className="link" onClick={() => report(v.registrable, true)}>Mark it as safe</button></> : null}
        </div>
      )}

      <form
        className="check"
        onSubmit={(e) => {
          e.preventDefault()
          if (manual.trim()) setOverride(manual.trim())
        }}
      >
        <label htmlFor="link">Not sure about a link?</label>
        <div>
          <input id="link" value={manual} spellCheck={false} autoComplete="off" placeholder="Paste it here" onChange={(e) => setManual(e.target.value)} />
          <button type="submit">Check</button>
        </div>
        {override && (
          <button type="button" className="link" onClick={() => { setOverride(null); setManual('') }}>Back to the open website</button>
        )}
      </form>

      <details className="more">
        <summary>Details</summary>
        <div className="row">
          <span>Scoring</span>
          <div className="modeseg" role="group" aria-label="Scoring engine">
            <button aria-pressed={mode === 'rules'} onClick={() => switchMode('rules')}>Rules</button>
            <button aria-pressed={mode === 'ml'} onClick={() => switchMode('ml')}>ML</button>
          </div>
        </div>
        {v && (mode === 'ml' && mlVerdict ? <MLBlock v={mlVerdict} /> : <RulesBlock v={v} />)}
        <div className="row"><span>Fakes blocked</span><b>{stats.blocked}</b></div>
        <div className="row"><span>Sites checked</span><b>{stats.scanned}</b></div>
        <div className="row"><span>Sites you visit often, also protected</span><b>{learned}</b></div>
        {recent.length > 0 && (
          <>
            <h2>Recently blocked</h2>
            <ul className="recent">
              {recent.map((t, i) => <li key={i}><span>{t.host}</span><span className="muted">fake {t.brand}</span></li>)}
            </ul>
          </>
        )}
        <p className="muted">Unmaskr can make mistakes. Always check the address bar before you enter a password or pay.</p>
      </details>
    </div>
  )
}

function Stage({ v, official, allowed }: { v: Verdict; official: string | null; allowed: boolean }) {
  const ref = useRef<HTMLDivElement>(null)
  // Replay only when the answer changes, not when a setting does.
  const key = [v.host, v.level, v.score, official, allowed].join('|')
  useEffect(() => {
    const fake = v.level !== 'safe' && v.brand
    const segs = fake ? segments(v.host, v.brand) : segments(v.host, null)
    const s: Screen = { host: v.host, segs, letters: LETTERS, tone: 'plain', title: '', note: [] }
    if (fake) {
      const b = v.brand!
      const name = brandLabel(b)
      Object.assign(s, {
        tone: v.level === 'dangerous' ? 'red' : 'amber',
        title: v.level === 'dangerous' ? `This is not the real ${name}` : `This may not be the real ${name}`,
        note: [reason(v, segs)],
        go: {
          label: b.category === 'Your site' ? `Go to ${b.domain}` : `Go to the real ${b.name}`,
          run: () => { chrome.tabs.update({ url: `https://${b.domain}/` }).then(() => window.close(), () => {}) },
        },
      })
    } else if (v.level !== 'safe') Object.assign(s, { tone: 'amber', title: 'Be careful with this address', note: [v.signals[0]?.detail ?? ''] })
    else if (official) Object.assign(s, { tone: 'blue', title: `This is the real ${official}`, note: ['The address is an official one.'] })
    else if (allowed) Object.assign(s, { title: 'You marked this site as safe' })
    else Object.assign(s, { title: 'Nothing suspicious found', note: ['It doesn’t look like a copy of any brand Unmaskr knows. Still check before you pay.'] })
    return unmask(ref.current!, s)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key])
  return <div ref={ref} className={`stage small ${v.level === 'safe' ? 'short' : ''}`} />
}

const FRIENDLY: Record<string, string> = {
  bestSim: 'Resembles a brand',
  simUnofficial: 'Looks like a brand, not official',
  homoglyph: 'Disguised letters',
  mixedScript: 'Mixed alphabets',
  skelExact: 'Exact brand once un-disguised',
  embedLure: 'Brand + bait word',
  subBrand: 'Brand in a sub-domain',
  subUnofficial: 'Brand sub-domain, not official',
  embedded: 'Brand inside a longer name',
  tldSuspicious: 'Throwaway ending',
  lureCount: 'Urgency / bait words',
  digitRatio: 'Digits in the name',
  hyphenCount: 'Hyphens in the name',
  nearestTranspose: 'Swapped letters',
  nearestVisual: 'Digit/letter look-alike',
  official: 'Official address',
  exactCore: 'Brand name on another domain',
  homoglyphCount: 'Disguised characters',
  sldLen: 'Name length',
  brandBeforeAt: 'Brand address before an @',
  ngramImprob: 'Unusual mix of letters',
}

function MLBlock({ v }: { v: MLVerdict }) {
  const top = v.contributions.filter((c) => Math.abs(c.contribution) > 0.05).slice(0, 4)
  const maxAbs = Math.max(...top.map((c) => Math.abs(c.contribution)), 0.01)
  return (
    <>
      <div className="row"><span>Chance it is fake</span><b>{Math.round(v.probability * 100)}%</b></div>
      <div className="contribs">
        {top.map((c, i) => {
          const color = c.contribution >= 0 ? RED : BLUE
          return (
            <div key={i} className="contrib">
              <span className="cname">{FRIENDLY[c.feature] ?? c.feature}</span>
              <span className="cbar"><span style={{ width: `${(Math.abs(c.contribution) / maxAbs) * 100}%`, background: color }} /></span>
              <span className="cval" style={{ color }}>{c.contribution >= 0 ? '+' : ''}{c.contribution.toFixed(2)}</span>
            </div>
          )
        })}
      </div>
      <p className="muted">Red points to a fake, blue to a real site.</p>
    </>
  )
}

function RulesBlock({ v }: { v: Verdict }) {
  return (
    <>
      <div className="row"><span>Risk score</span><b>{v.score} / 100</b></div>
      {v.brand && v.trace.length > 0 && v.level !== 'safe' && <Alignment trace={v.trace} brand={v.brand.core} />}
      <ul className="sigs">
        {v.signals.slice(0, 4).map((s, i) => <li key={i}><b>{s.label}</b><span className="muted">{s.detail}</span></li>)}
      </ul>
    </>
  )
}

function Alignment({ trace, brand }: { trace: EditOp[]; brand: string }) {
  const col = (op: EditOp) => (op.type === 'match' ? BLUE : op.type === 'sub' ? (op.kind === 'visual' ? '#ffc02e' : RED) : '#a4abba')
  return (
    <div className="arow" role="img" aria-label={`Compared letter by letter with ${brand}`}>
      {trace.map((op, i) => (
        <span key={i} style={{ color: col(op) }}>{op.a ?? '–'}<i />{op.b ?? '–'}</span>
      ))}
    </div>
  )
}

document.head.append(Object.assign(document.createElement('style'), { textContent: STAGE_CSS }))
createRoot(document.getElementById('root')!).render(<Popup />)
