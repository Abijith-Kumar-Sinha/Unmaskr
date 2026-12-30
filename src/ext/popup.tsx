/// <reference types="chrome" />
import { useEffect, useMemo, useRef, useState } from 'react'
import { createRoot } from 'react-dom/client'
// Verdicts come from the background service worker (one copy of the engine).
import type { Verdict } from '../algorithms/scoring'
import type { MLVerdict } from '../algorithms/mlScore'
import type { EditOp } from '../algorithms/editDistance'
import { trustedCount, getStats, getRecent, getEnabled, setEnabled, getScoreMode, setScoreMode, getAllow, addAllow, removeAllow, clearHistory, getLearn, setLearn, type ScoreMode, type Threat } from './storage'
import { LETTERS } from './letters'
import { ANYONE, SHORTENERS } from './links'
import { STAGE_CSS, learned, reason, segments, unmask, type Screen } from './unmask'
import './popup.css'

const openHelp = () => void chrome.tabs.create({ url: 'help.html' })

const SUPPORT = 'unmaskr.support@gmail.com'
/** Opens the person's own mail app with the site's name filled in (never the page's full
 *  address). They see all of it, and nothing leaves unless they press send. */
const mistake = (host: string, said: string) => `mailto:${SUPPORT}?subject=${encodeURIComponent('Unmaskr got something wrong')}&body=${encodeURIComponent(
  `Website: ${host}\nUnmaskr said: ${said}\nVersion: ${chrome.runtime.getManifest().version}\n\nWhat went wrong?\n`)}`

// One checked address, and how many there were in the pasted message.
interface Answer { v: Verdict; official: string | null; ml: MLVerdict | null; hidden: boolean; n: number }
const badness = (a: Answer) => (a.v.level === 'dangerous' ? 3000 : a.v.level === 'suspicious' ? 2000 : a.hidden ? 1000 : ANYONE[a.v.host] ? 500 : a.official || /^(?:bank|gov|nic)\.in$/.test(a.v.tld) ? -100 : 0) + a.v.score
const ask = (items: { op: string; input: string }[]) => chrome.runtime.sendMessage({ type: 'pg-engine', items }).catch(() => []) as Promise<unknown[]>

async function check(tabHost: string | null, pasted: string | null, ml: boolean): Promise<Answer | null> {
  const links = pasted === null ? [tabHost!] : (((await ask([{ op: 'links', input: pasted }]))?.[0] as string[] | null) ?? [pasted]) // null: far too long, which the engine will say
  const ops = ['analyze', 'official', ...(ml ? ['ml'] : [])]
  const items = links.flatMap((input) => ops.map((op) => ({ op, input })))
  const got: unknown[] = []
  for (let i = 0; i < items.length; i += 480) got.push(...((await ask(items.slice(i, i + 480))) ?? [])) // the worker takes 500 at a time
  const all = links.map((link, i): Answer => {
    const v = got[i * ops.length] as Verdict
    return {
      v, official: (got[i * ops.length + 1] as string) ?? null, ml: ml ? ((got[i * ops.length + 2] as MLVerdict) ?? null) : null, n: links.length,
      hidden: pasted !== null && SHORTENERS.has(v?.host) && /[a-z]\/[^/\s]/i.test(link.replace(/^https?:\/\//i, '')),
    }
  }).filter((a) => a.v && (a.v.level !== 'safe' || a.v.host.includes('.'))) // 'refund@ybl' or a phone number is no link
  return all.sort((a, b) => badness(b) - badness(a))[0] ?? null
}

const RED = '#ff6b81'
const BLUE = '#6d9bff'

function Popup() {
  const [tabHost, setTabHost] = useState<string | null>(null)
  const [learned, setLearned] = useState(0)
  const [learning, setLearning] = useState(false)
  const [stats, setStats] = useState({ scanned: 0, blocked: 0 })
  const [recent, setRecent] = useState<Threat[]>([])
  const [manual, setManual] = useState('')
  const [pasted, setPasted] = useState<string | null>(null)
  const [enabled, setEnabledState] = useState(true)
  const [mode, setMode] = useState<ScoreMode>('rules')
  const [allow, setAllow] = useState<string[]>([])
  const [ready, setReady] = useState(false)
  const [warned, setWarned] = useState(false) // the page has our yellow bar
  const [fine, setFine] = useState(false) // its address resembles a brand's, but the page was read and is a site of its own
  const [told, setTold] = useState(false)

  useEffect(() => {
    ;(async () => {
      setEnabledState(await getEnabled())
      setMode(await getScoreMode())
      setAllow(await getAllow())
      try {
        const [tab] = await chrome.tabs.query({ active: true, currentWindow: true })
        if (tab?.url) {
          const u = new URL(tab.url)
          setWarned((await chrome.action.getBadgeText({ tabId: tab.id })) === '!') // first, or 'Nothing suspicious' could show for a moment
          setFine((await chrome.storage.session.get('fine:' + tab.id))['fine:' + tab.id] === u.hostname)
          if (u.protocol === 'http:' || u.protocol === 'https:') setTabHost(u.hostname)
        } else if (tab?.id) {
          // Chrome doesn't tell us the address of our own warning page: ask what it stopped.
          const last = (await chrome.storage.session.get('tab:' + tab.id))['tab:' + tab.id] as { host: string; at: string } | undefined
          if (last?.at === 'leaving') setTabHost(last.host)
        }
      } catch {
        /* ignore */
      }
      setReady(true)
      setLearning(await getLearn())
      setLearned(await trustedCount())
      setStats(await getStats())
      setRecent(await getRecent())
    })()
  }, [])

  const allowSet = useMemo(() => new Set(allow), [allow])
  // undefined: not known yet; null: nothing in the pasted text is a link
  const [answer, setAnswer] = useState<Answer | null | undefined>()
  useEffect(() => {
    let live = true
    if (pasted === null && !tabHost) return
    void check(tabHost, pasted, mode === 'ml').then((a) => { if (live) setAnswer(a) })
    return () => {
      live = false
    }
  }, [tabHost, pasted, mode, allow])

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

  const open = pasted !== null || tabHost
  const a = open ? answer : undefined
  const v = a?.v
  const allowed = !!v && allowSet.has(v.registrable)
  const onPage = warned && pasted === null && !allowed && v?.level === 'safe'
  const ownSite = fine && !warned && pasted === null && v?.level === 'suspicious'
  return (
    <div>
      <header className="hd">
        <img src="icons/icon48.png" alt="" width="26" height="26" />
        <span className="name">Unmaskr</span>
        <span className="state">{enabled ? 'On' : 'Paused'}</span>
        <button className="switch" role="switch" aria-checked={enabled} aria-label="Protection" onClick={toggle} />
      </header>

      {!enabled && <p className="paused">Paused. Websites are not being checked.</p>}

      {a && v ? <Stage a={a} allowed={allowed} onPage={onPage} ownSite={ownSite} /> : a === null ? (
        <div className="empty">
          <h1>No link in this message</h1>
          <p>Unmaskr can only check website links. Don’t call a number or send money just because a message says so.</p>
        </div>
      ) : ready && !open ? (
        <div className="empty">
          <h1>Nothing to check here</h1>
          <p>{enabled ? 'Unmaskr stays quiet until a site looks fake. ' : ''}Got a strange message? Paste it below.</p>
        </div>
      ) : <div className="empty" />}

      {a && a.n > 1 && <p className="count">{a.n} links checked.{v!.level !== 'safe' || a.hidden ? ' This is the worst one.' : ''}</p>}

      {v && !ownSite && (v.level !== 'safe' || allowed || onPage) && (
        <div className="fp">
          {/* A disguised domain can't be allowlisted (one mis-click must not
              whitelist pаypal.com forever). An old entry can still be undone. */}
          {allowed ? <><span>You marked this site as safe.</span><button className="link" onClick={() => report(v.registrable, false)}>Undo</button></>
            : v.homoglyphs.length > 0 ? <span>It uses disguised letters, so it can’t be marked safe.</span>
              : v.registrable ? <><span>Sure this site is fine?</span><button className="link" onClick={() => report(v.registrable, true)}>Mark it as safe</button></> : null}
          {!allowed && <button className="link" onClick={openHelp}>I already typed something here</button>}
        </div>
      )}

      <form
        className="check"
        onSubmit={(e) => {
          e.preventDefault()
          if (manual.trim()) setPasted(manual.trim())
        }}
      >
        <label htmlFor="link">Not sure about a message or link?</label>
        <div>
          <input id="link" value={manual} spellCheck={false} autoComplete="off" placeholder="Paste all of it here" onChange={(e) => setManual(e.target.value)} />
          <button type="submit">Check</button>
        </div>
        {pasted !== null && (
          <button type="button" className="link" onClick={() => { setPasted(null); setManual('') }}>{tabHost ? 'Back to the open website' : 'Clear'}</button>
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
        {v && (mode === 'ml' && a?.ml ? <MLBlock v={a.ml} /> : <RulesBlock v={v} />)}
        <div className="row"><span>Fakes blocked</span><b>{stats.blocked}</b></div>
        <div className="row"><span>Sites checked</span><b>{stats.scanned}</b></div>
        <div className="row">
          <span>Also protect sites I visit often
            <small className="muted">Keeps a list of them on this computer.{learning && ` ${learned} so far.`}</small></span>
          <button className="switch" role="switch" aria-checked={learning} aria-label="Also protect sites I visit often"
            onClick={() => { setLearning(!learning); void setLearn(!learning).then(trustedCount).then(setLearned) }} />
        </div>
        {allow.length > 0 && (
          <>
            <h2>Sites you marked as safe</h2>
            <ul className="recent">
              {allow.map((d) => <li key={d}><span>{d}</span><button className="link" onClick={() => report(d, false)}>Remove</button></li>)}
            </ul>
          </>
        )}
        {recent.length > 0 && (
          <>
            <h2>Recently blocked</h2>
            <ul className="recent">
              {recent.map((t, i) => <li key={i}><span>{t.host}</span><span className="muted">{t.brand === 'a brand' ? 'risky address' : `fake ${t.brand}`}</span></li>)}
            </ul>
          </>
        )}
        <p><button className="link" onClick={openHelp}>I typed something on a fake site</button></p>
        <p><button className="link" onClick={() => void clearHistory().then(() => { setLearned(0); setStats({ scanned: 0, blocked: 0 }); setRecent([]) })}>Clear my history</button></p>
        <p className="muted">Unmaskr can make mistakes. Always check the address bar before you enter a password or pay.</p>
      </details>
      <p className="tell">
        Missed a fake, or warned about a good site? <a className="link" target="_blank" onClick={() => setTold(true)}
          href={mistake(v?.host ?? '', !v ? 'nothing' : allowed ? 'marked as safe' : ownSite ? 'an ordinary site' : onPage ? 'be careful (page)' : `${v.level} (${v.score})`)}>Tell us</a>
        {told && <span> If no email opened, write to {SUPPORT}.</span>}
      </p>
    </div>
  )
}

function Stage({ a: { v, official, hidden }, allowed, onPage, ownSite }: { a: Answer; allowed: boolean; onPage: boolean; ownSite: boolean }) {
  const ref = useRef<HTMLDivElement>(null)
  // Replay only when the answer changes, not when a setting does.
  const key = [v.host, v.level, v.score, official, allowed, hidden, onPage, ownSite].join('|')
  useEffect(() => {
    const fake = v.level !== 'safe' && v.brand && !ownSite
    const segs = fake ? segments(v.host, v.brand) : segments(v.host, null)
    const s: Screen = { host: v.host, segs, letters: LETTERS, tone: 'plain', title: '', note: [] }
    if (fake) {
      const b = v.brand!
      Object.assign(s, {
        tone: v.level === 'dangerous' ? 'red' : 'amber',
        title: learned(b) ? 'Check this address' : `This ${v.level === 'dangerous' ? 'is not' : 'may not be'} the real ${b.name}`,
        note: [reason(v, segs)],
        go: learned(b) ? undefined : {
          label: `Go to the real ${b.name}`,
          run: () => { chrome.tabs.update({ url: `https://${b.home ?? b.domain}/` }).then(() => window.close(), () => {}) },
        },
      })
    } else if (ownSite) Object.assign(s, { title: `This is not ${v.brand!.name}`, note: ['The address looks similar, but the page goes by its own name and looks like an ordinary site.'] })
    else if (v.level !== 'safe') Object.assign(s, { tone: v.level === 'dangerous' ? 'red' : 'amber', title: v.level === 'dangerous' ? 'This site is not what it seems' : 'Be careful with this address', note: [v.signals[0]?.detail ?? ''] })
    else if (onPage) Object.assign(s, { tone: 'amber', title: 'Be careful on this page', note: ['Its address isn’t a known copy, but something on the page looks fake. Read the yellow bar before you type anything.'] })
    else if (hidden) Object.assign(s, { title: 'This short link hides where it goes', note: ['The real address shows only after it opens. Unmaskr checks that page too. If you don’t know who sent it, don’t open it.'] })
    else if (ANYONE[v.host]) Object.assign(s, { title: 'Anyone can make a page here', note: [`The address belongs to ${ANYONE[v.host]}, but it doesn’t say who wrote this page. Never type an OTP, PIN, password or card number into it.`] })
    else if (official) Object.assign(s, { tone: 'blue', title: `This is the real ${official}`, note: ['The address is an official one.'] })
    else if (v.tld === 'bank.in') Object.assign(s, { tone: 'blue', title: 'This is a real Indian bank address', note: ['Only banks can have an address ending in .bank.in.'] })
    else if (v.tld === 'gov.in' || v.tld === 'nic.in') Object.assign(s, { tone: 'blue', title: 'This is a real Indian government address', note: [`Only government offices can have an address ending in .${v.tld}.`] })
    else if (v.brand && !learned(v.brand)) Object.assign(s, { title: `This may be ${v.brand.name}’s own site`, note: [`Unmaskr can’t be sure. The address it knows is ${v.brand.domain}.`] })
    else if (allowed) Object.assign(s, { title: 'You marked this site as safe' })
    else Object.assign(s, { title: 'Nothing suspicious found', note: ['It doesn’t look like a copy of any brand Unmaskr knows. Still check before you pay.'] })
    return unmask(ref.current!, s)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key])
  return <div ref={ref} role="status" className={`stage small ${v.level === 'safe' ? 'short' : ''}`} />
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
